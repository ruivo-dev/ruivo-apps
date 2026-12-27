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
