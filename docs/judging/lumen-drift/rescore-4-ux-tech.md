# Lumen Drift — Judge 4 RE-SCORE (v0.41.0): UX/UI, onboarding, accessibility, mobile, performance, technical quality, release polish

**Judge:** 4 (UX/tech) · **Date:** 2026-12-27 · **Live build:** https://apps.ruivo.dev/lumen-drift/ — `VERSION = "0.41.0"` (cache-busted `?cb=…` on every load; live `meta.js` now carries 5 `collectFragment` hits; live `styles.css`/`onboarding.js`/`controls.js`/`photo.js`/`minimap.js` identical to checkout)
**Checkout read:** `/Users/ruivo/.t3/worktrees/repo/t3-a9918645-a64ea49d4a4d4561/apps/lumen-drift/` (new: `shell.js`, `pause.js`, `settings.js`, `audio.js`, `painted-cards.js`, `fonts/`; changed `index.html` 221→340 lines, `app.js`, `meta.js`, `online.js`, `styles.css`, version 0.41.0)
**Method:** fresh Playwright Chromium 159 runs (headless, `--enable-gpu --ignore-gpu-blocklist`, ANGLE Metal, Apple M1, 8 cores/16 GB):
- desktop 1440×900 @dpr1: cold load (veil screenshot at 0.4 s), title, Daily/About drawers, start via click **and** Enter, 22 s straight flight (lights, first shrine, Bloom Run, 4 field notes), pause (Esc ×2, Resume click, Controls from pause), hangar all 4 tabs, `O` after hangar, photo, `?` legend, 30-tab pause focus test, 20-tab hangar focus test, text-size census, toast/score/error observers.
- performance: `?stats=1` + independent rAF + `PerformanceObserver('longtask')` on cold load (16×0.5 s samples), 10 s flight samples, rAF windows flying / pause open / hangar open.
- mobile 390×844 @dpr3 (isMobile, hasTouch, mid tier): title, tap-to-start, top bar, gameplay, `☰` pause sheet, hangar, audio panel bounds; plus 360×640, 320×568, 844×390 landscape, 1024×768 layout audits (rects in viewport, pairwise overlaps).
**Screenshots (inspected):** all `rescore4-*` under `docs/judging/lumen-drift/rescore/` (see §7).

---

## 1. Before → after score table

| # | Area | Before (v0.40.0) | After (v0.41.0) | One-line evidence |
|---|---|---|---|---|
| 1 | Intro / start screen & first impression | 5.0 | **9.0** | Full-bleed living valley with megafauna, Instrument Serif wordmark, gold "Begin flight", `Daily pilots / About` drawers; no leaderboard/changelog/seed/version/host chrome above the fold; "Click or press any key" / "Tap to begin" → `rescore4-01`, `rescore4-20`, `rescore4-02` |
| 2 | Onboarding & first 60 seconds | 6.0 | **8.5** | No postcard/upsell toasts; lights 1→2→3 by ~4.4 s, first shrine lit ~6 s (score 5), 8 lights in 22 s; **but** the first toast at spawn is now a warning: "Canyon wall · ease back toward the river" → `rescore4-04`, `rescore4-06` |
| 3 | HUD clarity / readability / hierarchy | 5.5 | **8.0** | Labelled chips `1 CARRIED` / `3 LUMEN` with lantern/lumen emblems; desktop visible text floor 11 px (was 8–11 px); mobile region wraps un-truncated ("Crystal Highlands") and guide row returns ("✦ Lights 14u"); still 4 overlapping light read-outs and a 9-control top bar → `rescore4-22`, `rescore4-05` |
| 4 | Menu, hangar, settings, audio/photo/map UX | 4.0 | **8.5** | "Field pause" with Resume/Photo/Hangar/Controls/Minimap + Replay/Restart/Quit + sensitivity/invert/shake/quality/reduce-motion/flashes/audio/Reset; "Field locker" with 9 painted SVG assets (ship per skin, 4 painted postcards, upgrade deltas "23.0 → 24.2 u/s"), Account & Save collapsed, "4 field notes", copy fixed; photo bar has FOV read-out; no key remap, quality needs relaunch, hangar still scrolls at 900 px → `rescore4-08`, `rescore4-15`, `rescore4-16-hangar-tab2.png`, `rescore4-18` |
| 5 | Mobile layout & touch UX | 4.5 | **8.5** | 390 top bar = `1 CARRIED · 3 LUMEN · ☰`; audio x16–374 (no clip); `☰` pause sheet 390×720 fits and is excellent; layout audit 320/360/390/844×390/1024: **0 out-of-viewport rects, 0 overlaps**, Start CTA in view everywhere; hangar fits (374×824) but scrolls 1219 vs 822 → `rescore4-20`, `rescore4-22`, `rescore4-31`, `rescore4-26/27-*` |
| 6 | Accessibility | 4.0 | **8.0** | Pause focus trap verified (30/30 Tabs stay inside), hangar trap verified (20/20), legend moves focus to close and Esc returns; `O` works after hangar; Reduce motion / Soften flashes / Screen shake / Invert-Y controls exposed; reduced-motion effect on 3D not re-verified in this pass; no remap; 11 px floor only measured on desktop → `rescore4-08`, `rescore4-09` |
| 7 | Desktop performance / frame pacing | 6.5 | **7.5** | Veil + faster scaler recovery: PR 0.82 @flight start → 0.94 @3 s → 1.00 @6 s (was 0.67 → 0.87 @20 s); steady 60 fps, p95 16.7–16.8 ms, 0 frames >34 ms in flight/pause/hangar; **startup 407 ms long task at 587 ms and 400 ms frame gap at 1000 ms remain**; triangles now 237–246k vs 180k documented high-tier budget → `rescore4-28`, `rescore4-29` |
| 8 | Mobile performance & budgets | 6.0 | **7.0** | Mid tier, no page errors, no crashes at dpr3; **not re-measured** (no mobile `?stats=1`/rAF pass this round) — score reflects fixed layout/UX + likely same startup clamp; must be validated on real hardware |
| 9 | Bugs, console errors, broken states | 3.0 | **8.0** | 0 pageerrors across ~60 s of flight incl. 4 field notes & 2+ regions (was 8 TypeErrors/22 s); field notes record & persist; prior layout defects gone; **still** `GET /api/save/<profile>` 404 → console error on every new profile; startup hitch |
| 10 | Controls clarity & feedback / recovery | 5.0 | **8.0** | Legend complete (WASD, mouse/arrows, Space/C, Shift, X, H, L, M, P, I, O, ?, Esc; double-click tip), dev copy removed, pause lists shortcuts, phase pips, clear actionable wall nudge; no key remap; photo FOV read-only; no reset-save/offline messaging seen |
| 11 | UI cohesion with art direction | 4.0 | **8.5** | Instrument Serif/Sans self-hosted + preloaded, custom emblem sprite (lantern/lumen/creature/map/photo/menu/audio), paper-grain panels, ink/gold palette, "Field manual / Field pause / Field locker / About this valley", painted skin + postcard art, hand-drawn veil mark → `rescore4-01`, `rescore4-15`, `rescore4-16-hangar-tab2.png` |
| 12 | Perceived production value / polish | 4.5 | **8.0** | Title/start screen now reads as a shipped indie game; pause/settings/hangar present; OG title/description added; loaded via `fonts/` preload + veil; still no `og:image`/capsule/trailer; 404 console error + 400 ms startup hitch + "Canyon wall" greeting undercut polish |
| | **Overall** | **4.8** | **8.1** | |

---

## 2. Overall before → after

**4.8 / 10 → 8.1 / 10 (+3.3).** This is a genuine transformation of the shell: the title screen, pause/settings, hangar, HUD labels, typography, iconography, mobile top bar, and onboarding quiet zone all landed and work on the live v0.41.0 build. Nothing here is a cosmetic re-skin of my earlier score — every increase is tied to something inspected on the live site this round. The remaining 1.4–1.9 points to a 9.5–10 are concentrated in **startup hitch / scaler**, **one leftover console 404**, **a handful of UX nits**, and **unverified real-device mobile performance**.

---

## 3. What genuinely improved (with evidence)

1. **Title screen → real title screen** (`rescore4-01-intro-desktop.png`, `rescore4-20-mobile-intro.png`): 751 px web card gone; full-bleed painted valley with a megafauna creature at centre, drifting flock, serif "Lumen *Drift*", tagline, lantern mark, gold CTA, `DAILY PILOTS`/`ABOUT` pills, "CLICK OR PRESS ANY KEY"→"TAP TO BEGIN". Leaderboard, name field, changelog, version, seed, "Gouache valley experiment", `ruivo.dev`/`All apps` all moved into the right-side **Pilot ledger** drawer (`rescore4-02`, `rescore4-03`) or removed. Enter key starts (`body` → `playing is-onboarding`).
2. **Loading veil** (`rescore4-00-veil.png`): painted lantern mark with "Lumen Drift / Waking the valley" fades over ~420 ms after load; first paint at 284 ms, load 367 ms.
3. **Pause & Settings** (`rescore4-08-pause-menu.png`, `rescore4-31-mobile-menu.png`): `Esc` opens "Field pause / Paused" (`Resume flight`, `Photo mode`, `Hangar & unlocks`, `Controls`, `Toggle minimap`; `Replay first flight`, `Restart run`, `Quit to title`; Look sensitivity ×1.00, Invert look Y, Screen shake 100 %, Render quality Auto/Low/Mid/High, Reduce motion, Soften flashes, Sound Master/Ambience/Effects, "Saved on this device.", Reset settings). Esc toggles open/closed; Resume click works; pause sheet on mobile is a clean bottom sheet.
4. **Hangar → Field locker** (`rescore4-15-hangar-skins.png`, `rescore4-16-hangar-tab2.png`, `rescore4-16-hangar-tab1/3.png`): every skin now has a unique painted ship illustration (Kite Classic, Ember Moth, Tide Glass, Sun Heron, Night Orchid, Prism Drift) with `Equipped` / `Unlock · 12` buttons; Postcards are real painted vignettes (parasol tree, mauve arch, ochre grove, reeds/mist) with one-line region lore; Upgrades show concrete deltas; page copy now consistent ("Skins, trails and postcards are cosmetic. Flight upgrades tune the scout. Everything is earnable by flying."); "ACCOUNT & SAVE" collapsed to a disclosure; **"4 field notes"** displayed.
5. **Field notes & collectFragment fixed live**: headed "0 field notes" → "4 field notes" after 14 s of flight; zero `meta.collectFragment` pageerrors across three runs (total ~60 s flight).
6. **HUD**: top bar is `[lantern 1 CARRIED] [lumen 3 LUMEN]` + labelled tools; visitor chip reads "Seen"; desktop text census min **11 px** (`chip-label`, `region-name`), 12 px light-hud/quest, 12.5–14 px body (was 8–11 px); mobile region wraps ("Crystal Highlands") and guide row is back (`✦ Lights 14u`).
7. **Controls legend** (`rescore4-09`, `rescore4-19`): complete Desktop column incl. Map/Photo/Audio/Hangar/Capture mouse/Controls/Pause; Touch column mentions `☰ Menu`; dev sentence replaced by "Double-click the view to capture the mouse. Esc opens the pause menu · ? reopens this page."; focus lands on the close button.
8. **Onboarding**: no "Postcard · Crystal Highlands +3 lumen" and no "Hangar · … can be unlocked" toasts in the observer log; welcome trail collected 3 lights in the first ~4 s; "First shrine lit ✦ the valley blooms" around 6 s; onboarding card now has phase pips (`◆◇`), then Bloom Run HUD (`rescore4-06`, `rescore4-07`).
9. **Mobile**: top bar reduced to 3 items; audio panel `x=16..374` at 390 vw (was right edge 425, clipped); hangar 374×824; pause sheet 390×720; 320/360/390/844×390/1024 audits all pass with Start CTA in view and zero overlaps (landscape hides guide rows by design, keeps `☰` menu with Controls).
10. **Performance**: overlay opens no longer hitch (pause-open rAF 60 fps p95 16.8; hangar-open rAF 60 fps p95 16.7; baseline 60 fps p95 16.7, 0 frames > 34 ms); scaler recovers from 0.82 to 1.00 by ~6 s after flight start (was 0.67 → 0.87 at 20 s).

---

## 4. Biggest remaining gaps to 9.5–10 (priority order, with fixes)

1. **Startup 400 ms hitch is still there and the scaler still clamps the first seconds.** Cold-load numbers this round: long task **407 ms @587–994 ms**, frame gap **400 ms @1000 ms**, then flight PR **0.82 @1 s → 0.94 @3 s → 1.00 @6 s**; the 2-rAF+420 ms veil timer (~820 ms) lifts the veil while the hitch is still running. → Fix in `app.js`/`shell.js`: await `renderer.compileAsync(scene, camera)` (or render a tiny offscreen warm-up frame) *before* `hideVeil()`; lift veil on the first frame ≤ 20 ms; add a 2 s / 3-frame startup grace in the scaler (`app.js:4588-4616`) so the first real frame never triggers `degradePerformance`; start PR at 1.0. **Acceptance:** no frame gap > 34 ms in the 2 s after veil lift; `qualityScale === 1` from start; startup long task ≤ 80 ms or fully behind veil.
2. **`GET /api/save/<profile>` 404 console error on every new profile** (still red in console every run; was a P0 in round 1). → Return 200 `{exists:false}` / 204 for unknown profiles in the save API or suppress the 404 log in `online.js`/`net.js`; add a deployed-URL smoke gate asserting **0 `pageerror` and 0 console.error** on a fresh profile. (Only console error left.)
3. **First message after "Begin flight" is a correction: "Canyon wall · ease back toward the river"** (`rescore4-04`). It fires immediately at spawn before/alongside "Gather the lights ahead". → Spawn with ≥ 12 u clearance from the canyon wall (or place spawn at `canyonCenter(z)` with margin), and gate wall toasts to after the first light is collected / 8 s. **Acceptance:** first toast on a fresh run is a reward ("First light"), never a warning.
4. **Real-device mobile performance/budget still unproven, and the high-tier triangle budget is now exceeded.** Mobile dpr3 was only layout-audited this round (no `?stats=1`/rAF/crash pass), and desktop now draws **237–246k triangles** vs the 180k documented high-tier budget (`docs/mobile-performance.md`; was 148–164k pre-overhaul) at 82–108 calls. → Run the documented 60 s passes on a mid-range Android + iPhone Safari (p50/p95, dropped %, PR, heap at 0/15 min, battery); decide whether to raise the documented budget (art gain is real and M1 still holds 60 fps) or trim farther LOD; on mobile keep PR ≥ 1.0 through onboarding.
5. **Hangar still overflows its own frame at 1440×900** (card 940×864, `scrollHeight 1086` vs `clientHeight 862`; mobile 1219 vs 822): "ACCOUNT & SAVE" and bottom rows sit below the fold. → Reduce card padding/thumbnail height so the first tab fits at 900 px, or pin header + collapse to a 2-row grid; keep Account & Save as a footer link. **Acceptance:** `scrollHeight <= clientHeight` on Skins tab at 1440×900; mobile ≤ 1.25 screens.
6. **Small UX/settings gaps:** no key/gamepad remapping (sensitivity + invert exist); "Render quality" only applies "from the next launch" (apply live or label as restart); photo bar shows `FOV 72°` but no FOV control; Esc from Controls (opened via pause) returns straight to flight instead of to pause; mobile minimap card shows only the `Lights` row (Waypoint row not visible in `rescore4-22`); repeated "Field …" prefix (Field locker / Field pause / Field manual / Field audio) is becoming a formula; `og:image`/capsule/title loop not added (`og:title`/`og:description` exist). → Remap editor in pause; live quality switch; FOV slider in photo tray; make legend-over-pause Esc return to pause; show "Waypoint" on mobile; add 1200×630 `og:image`.

---

## 5. Original P0 status (round 1 → v0.41.0 live)

| Original P0 | Status | Evidence |
|---|---|---|
| `meta.collectFragment is not a function` on every discovery | **FIXED** | live `meta.js` has 5 `collectFragment` refs (wrapper at ~1438-1446); 0 pageerrors in ~60 s flight; hangar shows "4 field notes" (`rescore4-15`) |
| Startup hitch + scaler clamps first 30 s | **PARTIAL** | veil added and recovery 6× faster (PR 1.00 by 6 s vs 0.87 at 20 s), but 407 ms long task @587 ms, 400 ms frame gap @1000 ms, PR still starts at 0.82 — root cause (no shader precompile / no scaler startup grace) not fixed |
| No pause/settings menu; Esc does nothing | **FIXED** | `Esc` → Field pause with Resume/Photo/Hangar/Controls/Replay/Restart/Quit + sensitivity/invert/shake/quality/reduce-motion/flashes/audio (`rescore4-08`, `rescore4-31`); Esc toggles; Resume works |
| Mobile top bar overflow, clipped audio panel, landscape overlap, CTA below fold | **FIXED** | 390 top bar = 3 items; audio x16–374; 320/360/390/844×390/1024 audit: 0 overflow, 0 overlaps, CTA in view (`rescore4-20/22/31`, `rescore4-26/27-*`) |
| Onboarding noise (postcard toast at 0:01, hangar upsell toasts) & frame-rate-dependent welcome trail | **MOSTLY FIXED** | no postcard/upsell toasts in observer log; 3 lights collected by ~4.4 s; shrine lit ~6 s; 8 lights/22 s. Residual: new "Canyon wall" spawn warning toast is the first message |
| New-profile `/api/save` 404 console error | **STILL OPEN** | `[http 404] …/api/save/<id>` + `console.error Failed to load resource` in every fresh run |

No original P0 regressed; no new pageerror, crash, or broken state was observed. Minor regressions/nits introduced by the overhaul: "Canyon wall" warning as first toast; legend-over-pause Esc skips the pause level; desktop triangle count up ~50 % over the documented budget; intro onboarding strip on desktop adds a second "Follow the lights…" + control-hint block under the tagline (slight duplication with About/Controls, but legible).

---

## 6. Reviewer caveats

- Single machine (Apple M1, ANGLE Metal, headless Chromium 159); mobile numbers are **not** re-measured this round — no claim made beyond layout and mid-tier selection.
- `?day=`, `?cycle=off`, `?weather=` not re-exercised (out of scope for this brief; covered by other judges).
- Reduced-motion/flash toggles were verified as present, persisted-in-UI controls and wired per commit message, but the actual 3D suppression (no camera shake / no FOV kick / no sway) was **not** re-verified frame-by-frame this pass.
- Hangar innerText after opening from an open pause overlay was empty in the first script (hangar behind pause, script error — not an app bug); re-tested cleanly in `r_panels2.mjs`.

---

## 7. Screenshot index (`docs/judging/lumen-drift/rescore/`)

- Desktop load/title: `rescore4-00-veil.png`, `rescore4-01-intro-desktop.png`, `rescore4-02-intro-daily-drawer.png`, `rescore4-03-intro-about-drawer.png`, `rescore4-28-intro-stats.png`, `rescore4-30-mobile-intro.png`
- Onboarding/gameplay: `rescore4-04-gameplay-start.png`, `rescore4-05-gameplay-flight.png`, `rescore4-06-gameplay-after-6s.png`, `rescore4-07-gameplay-after-22s.png`, `rescore4-14-gameplay-flight.png`
- Pause / legend / audio / photo: `rescore4-08-pause-menu.png`, `rescore4-29-pause-stats.png`, `rescore4-09-controls-legend.png`, `rescore4-19-controls-legend.png`, `rescore4-10-hangar-skins.png`, `rescore4-17-audio-panel.png`, `rescore4-18-photo-mode.png`
- Hangar: `rescore4-15-hangar-skins.png`, `rescore4-16-hangar-tab1.png`, `rescore4-16-hangar-tab2.png`, `rescore4-16-hangar-tab3.png`
- Mobile: `rescore4-20-mobile-intro.png`, `rescore4-22-mobile-gameplay.png`, `rescore4-23-mobile-audio.png`, `rescore4-24-mobile-pause.png`, `rescore4-25-mobile-hangar.png`, `rescore4-31-mobile-menu.png`
- Viewports: `rescore4-26-{1024x768,320x568,360x640,844x390-land}-intro.png`, `rescore4-27-{1024x768,320x568,360x640,844x390-land}-play.png`
