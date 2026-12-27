# Lumen Drift — Four-Judge Baseline and Overhaul Plan

Date: 2026-12-27 · Baseline build: live v0.40.0 (`https://apps.ruivo.dev/lumen-drift/`) ·
Target: every area ≥ 9.5, as close to *Scavengers Reign* as this codebase allows.

Full reports:

- [Judge 1 — Art Direction & Visual Identity](judge-1-art-direction.md) — **2.7 / 10**
- [Judge 2 — Gameplay, Controls & Feel](judge-2-gameplay-feel.md) — **3.6 / 10**
- [Judge 3 — World, Ecology, Narrative & Atmosphere](judge-3-world-atmosphere.md) — **2.4 / 10**
- [Judge 4 — UX, Onboarding, Accessibility, Performance & Polish](judge-4-ux-tech.md) — **4.8 / 10**

**Combined baseline: 3.4 / 10.** All four judges independently reached the same
verdict: this is a working procedural Three.js prototype with good intentions,
not yet a shipped game beside *Scavengers Reign*.

## Baseline scorecard

| Judge | Area | Score |
|---|---|---:|
| 1 | First impression / title & intro art | 3.5 |
| 1 | Overall art direction & SR resemblance | 2.5 |
| 1 | Color palette & lighting | 3.0 |
| 1 | Terrain & environment materials | 2.0 |
| 1 | Flora design & silhouettes | 2.5 |
| 1 | Fauna / creature design | 2.0 |
| 1 | Hero structures / landmarks / ruins | 2.5 |
| 1 | Player ship model & readability | 3.5 |
| 1 | Post-processing / atmosphere / bloom / fog | 2.0 |
| 1 | Weather / day-night / visual states | 2.5 |
| 1 | VFX (trails, particles, glows) | 2.5 |
| 1 | UI / HUD visual design | 4.0 |
| 2 | Controls & input responsiveness (desktop) | 6.5 |
| 2 | Controls / mobile / gamepad | 5.0 |
| 2 | Flight model & camera feel | 4.5 |
| 2 | Core gameplay loop | 2.0 |
| 2 | Objective clarity & moment-to-moment motivation | 3.0 |
| 2 | Risk/reward & tension (storm, carry) | 3.5 |
| 2 | Collection / delivery feedback & juice | 5.0 |
| 2 | Progression & unlocks | 4.0 |
| 2 | Pacing & session shape | 3.0 |
| 2 | Content variety & replayability | 3.5 |
| 2 | Challenge / balance | 2.5 |
| 2 | Bugs / friction | 2.0 |
| 3 | World scale & layout | 2.5 |
| 3 | Region / biome identity & transitions | 2.0 |
| 3 | Ecosystem believability | 2.5 |
| 3 | Landmark placement & composition | 2.5 |
| 3 | Discovery, secrets, field notes & lore | 2.0 |
| 3 | Environmental storytelling & ruins | 1.5 |
| 3 | Sense of wonder / awe moments | 2.5 |
| 3 | Scavengers Reign tone / authenticity | 1.5 |
| 3 | Audio design & music | 3.0 |
| 3 | Weather, day/night, seasonal states | 3.0 |
| 3 | Minimap / compass / guidance as world experience | 4.0 |
| 3 | Replay / return motivation | 2.0 |
| 4 | Intro / start screen & first impression UX | 5.0 |
| 4 | Onboarding & first 60 seconds | 6.0 |
| 4 | HUD clarity / readability / hierarchy | 5.5 |
| 4 | Menu, hangar, settings, audio/photo/map UX | 4.0 |
| 4 | Mobile layout & touch UX | 4.5 |
| 4 | Accessibility | 4.0 |
| 4 | Desktop performance / frame pacing | 6.5 |
| 4 | Mobile performance & budgets | 6.0 |
| 4 | Bugs, console errors, broken states | 3.0 |
| 4 | Clarity of controls & feedback / error recovery | 5.0 |
| 4 | Visual / narrative cohesion of UI with art direction | 4.0 |
| 4 | Perceived production value / storefront polish | 4.5 |

## The ten cross-cutting P0 defects

1. **Production bug:** `meta.collectFragment is not a function` throws on every
   landmark/structure discovery; field notes never record. Fixed in
   `4f2aa30` (meta.js DOM + fallback wrappers) — must ship.
2. **Broken core loop:** 11–15 of 16 light orbs spawn outside the flyable
   corridor; beacon de-overlap deletes shrines while chapters still use
   `floor(index/3)`, so no natural chapter can reach 3/3 or pay +12; the
   guided first shrine `beacon:-1` does not exist. Onboarding points at a ghost.
3. **Flight has no neutral:** uncommanded wind lift climbs +9.6 u in 3 s, hits
   the 22.5 u ceiling; FOV is wind-driven; Hover kills all translation; corridor
   clamp auto-yaws the ship up to 57°.
4. **Visual wash:** bloom/grade clips midtones and whites; bloom threshold too
   low; explosion of beige fog; fixed blurry terrain shader with bright white
   vein scribbles; sun/sky are flat; night/storm leave ship and structures
   day-lit; wind ribbons read as giant dotted arcs; wind currents are absent.
5. **Primitive hero assets:** flat slab canopies, banana fans, giant brown tube
   arches blocking the camera, floating box/cylinder/cone structures, blown-out
   ship engines, confetti fauna, no megafauna, no groundcover density.
6. **No title art direction:** dark blurred card, wall of web UI, host-site
   chrome, empty leaderboard, clipped footer; no composed vista.
7. **SaaS HUD and shell:** glass cards, identical currency glyphs, 8–11 px
   type, 3 simultaneous toasts, no pause/settings menu, gradient swatches in
   hangar, fake postcards, "cosmetic" copy contradicting mechanical upgrades.
8. **Mobile layout broken:** top bar overflows at 390/360/320 px, audio popover
   clipped, help unreachable, landscape minimap overlaps touch buttons, intro
   CTA below fold.
9. **Audio thin:** near-static sub-300 Hz drone (93.7% of energy < 300 Hz),
   silent weather, no music/region/event layers.
10. **Startup scaler punishes first frame:** 414 ms shader-compile hitch drives
    resolution to 0.67 for 15–30 s on an M1.

## Implementation workstreams (parallel, isolated worktrees)

| Branch | Owner | Scope | Judge reports |
|---|---|---|---|
| `ld/art-render` | Art/render worker | `app.js` sky/terrain/post/ship/intro camera, `post.js`, `weather.js`, `docs/art-direction.md` | J1, J3, J4 §4.7 |
| `ld/eco-assets` | World/asset worker | `heroes.js`, `flora.js`, `fauna.js`, `structures.js`, `ships.js`, `ecosystem.js`, new detail/billboard modules | J1, J3 |
| `ld/gameplay-audio` | Gameplay/audio worker | `gameplay.js`, `onboarding.js`, `controls.js`, `wind.js`, `app.js` simulation hooks, new audio/score module | J2, J3 §audio, J4 §onboarding |
| `ld/ux-shell` | UX/UI worker | `index.html`, `styles.css`, `meta.js`, `minimap.js`, `photo.js`, `performance.js`, fonts | J4, J1 §UI, J2 §UX |

Merged and verified on `t3/lumen-drift-judge-improvements`; release bump on
merge; pushed to `main` for GitHub Pages deployment, then re-scored by the same
four judges.

## Implementation outcome — v0.41.0 "The Painted Valley"

All four workstreams merged clean together (one conflict, `CAMERA` keys, resolved)
plus orchestrator wiring for pause/settings, reduced motion, the startup-scaler
grace window, and bridge underpass collision.

| Workstream | Commits | Highlights |
|---|---|---|
| Art/render | `509403a`, `b0521d5` | Palette/atmosphere state, painted sky + storm wall, world-space terrain strata/moss/river, filmic split-tone post with ink edges/grain, tamed glows, scavenger skiff, curated title vista, rewritten art bible |
| Eco/assets | `8f16b3e`, `0903c51` | Painted botanical card atlas, lit gouache material, rebuilt hero flora + region species + groundcover, grazing herds/jellies/skimmers + sky-ray and mossback megafauna, protected beacons as lantern-trees, pod pavilions, twin-rib bridges, overgrown ruins, organic visitor craft |
| Gameplay/audio | `c738e88`, `c2dc892` | Reachable lantern chains (2,368/2,368 sampled inside corridor), active-beacon 3-shrine chapters paying +12, single objective source, level trim/zero drift, Hover glide, speed FOV, soft corridor, storm weather/events, adaptive region score + ambience |
| UX/shell | `1cf52c6` | Cinematic title + Daily/About drawers, field-instrument HUD + labelled currencies, mobile menu, illustrated hangar/plates, pause/settings, focus traps, loading veil, photo FOV slider, fonts |
| Integration | `333642b`, `b96f4bd` | Pause freeze/resume/restart/quit/replay wiring, reduced-motion/shake/invert-Y/sensitivity hooks, boot scaler warmup, bridge underpass fix, version 0.41.0 |

Verification at merge:

- `bash scripts/build.sh` clean.
- `scripts/smoke.mjs`: 0 errors, deterministic ecosystem snapshots identical.
- `scripts/test-meta.mjs` (incl. new `collectFragment` DOM + headless guards),
  `test-onboarding.mjs`, `test-controls.mjs`, `test-world.mjs`,
  `test-explore.mjs`: green.
- `scripts/first-minute.mjs`: desktop + touch green, 0 errors.
- `scripts/test-gameplay-fixes.mjs`: pure + full Playwright browser green
  (opening trail after 5 s idle at 60 fps and 20 fps, chapter payout through
  the real page, storm event drive, audio layers, pointer lock safety).
- Responsive sweep 1440×900 / 1280×720 / 390×844 / 360×640 / 320×568 /
  844×390: zero horizontal overflow, CTA visible, pause sheet opens, 0 errors.
- Pause test: sim freezes while open, settings persist, resume continues,
  quit returns to title, restart starts a fresh run.
- Before/after screenshots in `docs/judging/lumen-drift/orch-baseline/` and
  `docs/judging/lumen-drift/merged-2/` (selected copies under `before/` and
  `after/`).

Known remaining gaps (honest): the world is still a shaped river corridor
(not the full 2.3 km open world prototyped in `terrain2.js`), postcards are
illustrated plates rather than live captures, and real-device mobile/gamepad
QA is still unverified hardware-wise. Re-judge after deployment for the
after-score.

## Independent re-score — v0.41.0 (same four judges)

| Judge | Baseline | v0.41.0 | Δ | Report |
|---|---:|---:|---:|---|
| 1 — Art direction & visual identity | 2.7 | **6.1** | +3.4 | [rescore-1-art-direction.md](rescore-1-art-direction.md) |
| 2 — Gameplay, controls & feel | 3.6 | **7.1** | +3.5 | [rescore-2-gameplay-feel.md](rescore-2-gameplay-feel.md) |
| 3 — World, ecology & atmosphere | 2.4 | **3.9** | +1.5 | [rescore-3-world-atmosphere.md](rescore-3-world-atmosphere.md) |
| 4 — UX, onboarding, accessibility, tech | 4.8 | **8.1** | +3.3 | [rescore-4-ux-tech.md](rescore-4-ux-tech.md) |
| **Combined** | **3.4** | **6.3** | **+2.9** | |

Every original P0 except the open-world terrain and the full startup-hitch
root cause was fixed, mostly fixed, or clearly improved:

- Art: title 3.5→8.0, post/grade 2.0→6.5, palette/lighting 3.0→6.5,
  terrain 2.0→6.0, structures 2.5→6.0, weather/day-night 2.5→6.5,
  UI art 4.0→7.0. Remaining art gaps: wind arcs (fixed in 0.41.1), overly
  bright greens, formulaic contour squiggles, cloud blobs, flat low-poly
  creatures, glow-disc ship silhouette.
- Gameplay: loop 2.0→7.0, flight 4.5→7.5, progression 4.0→8.0,
  controls 6.5→8.0, juice 5.0→7.5. Remaining: chapters are short (30–45 s),
  carry mass/storm risk too weak, minimap waypoint mismatch, duplicate carry
  HUD, false "CARRIED" payout label (label + minimap/duplicate cleanup in 0.41.1).
- World/ecology: still the biggest gap — unchanged corridor scale (3.0),
  weak biome separation (2.5), hashed generic field notes (3.0), static
  diorama ecology (4.5), audio loudness fixed but spatial/behaviour depth
  missing. Megafauna camera clipping flagged as a regression (faded out in
  0.41.1).
- UX/tech: title 5.0→9.0, onboarding 6.0→8.5, mobile 4.5→8.5, UX menus
  4.0→8.5, accessibility 4.0→8.0, bugs 3.0→8.0, desktop perf 6.5→7.5.
  Remaining: startup 400 ms compile hitch (precompile + veil hold in 0.41.1),
  fresh-profile save 404 (skipped in 0.41.1), hangar inner scroll (collapsed
  Account & save in 0.41.1), canyon-wall first toast (gated in 0.41.1),
  triangle budget 237–246k vs 180k documented, real-device mobile untested.

## v0.41.1 follow-up polish

- Wind VFX rebuilt: 3 thin surface-hugging streams, faded by 18–38u and hidden
  on title/photo — removes the dotted orbital arcs that hurt nearly every
  0.41.0 frame.
- Megafauna clearance: mossbacks fade in 18–36u from the scout and favour
  cliff-foot glades; sky-rays fly further ahead/higher/smaller.
- HUD truth: top chip reads "Lights" (gathered), pause reads "Lights gathered";
  canyon-wall hint suppressed for the opening 8s.
- Hangar Account & save collapsed by default; Skins tab fits 900px.
- Startup: `renderer.compileAsync` behind the painted veil, veil lifts on the
  first painted frame, scaler warmup 1.8s.
- Fresh profiles skip the cloud GET that logged a 404 (returning pulls intact).
- Audio master 0.52→1.5; day saturation 1.07→1.0; mobile minimap/objective
  cards trimmed and tip strip wraps.

The honest bottom line: 0.41.1 is a large, verified leap from 3.4 to about a
6–7/10 game, with several areas (title, mobile, menus, hangar, onboarding)
already at 8.5–9.0. Reaching 9.5–10 everywhere would need the next full
programme (open-world terrain/biomes, authored atlas/lore, living ecology,
real-device QA, continued hand-crafted art), not another patch.
