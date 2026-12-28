# Vesper — a murmuration at the edge of night

Guide a golden flock of starlings across the last light. Fold them into a ribbon, sweep up embers and comets, flare goshawks, kestrels and the Warden, then lead them into the roost at dawn.

- **Play:** <https://apps.ruivo.dev/vesper/>
- **Campaign:** three legs to dawn — Blue hour, Last light, First light — about two minutes.
- **Daily Dusk:** one shared date-seeded dusk for everyone. Best score for today is saved locally.
- **Long Dusk:** an endless run after dawn (or from the title). Every third leg wakes the Warden; each three-leg cycle gets longer, windier, dims ember yield, slows ember cadence, speeds up the hunters and from leg four adds a third hunter. Chase your best run.
- **Controls:** mouse / touch drag / `WASD` or arrows / gamepad left stick or D-pad to guide · hold `Shift`, right-click, `LB`/`LT` or the Fold button for a ribbon · click, quick tap, `Space`, `F`, or gamepad `A`/`RT` to flare · `Esc` / `P` / `Start` pauses. Gamepad menus: D-pad or bumpers switch mode on the title, `A`/`Start` starts, continues, resumes or retries, `B` backs out or closes the share card. `?daily=YYYY-MM-DD`, `?mode=endless`, `?seed=123`, `?quality=high|low`, `?mute=1`, `?reduced=1` also work.

## How it plays

| Idea | What it does |
| --- | --- |
| **Fold / Ribbon** | Hold Fold to tighten the murmur into a fast ribbon. The star tracks your aim faster, the flock sprints, and breath drains — release to let it bloom and refill. |
| **Embers & comets** | Only the guiding star gathers them: amber embers add 8 starlings and score 60 × chain. Occasional comets cross the valley, add 18 and pay 90 × chain. Chains climb to ×8. In Long Dusk later cycles dim both bird yield and spawn cadence. |
| **Murmuration** | Touching ×8 holds the chain long enough to shape the flock into a giant bird or tide for six seconds. Hunters hesitate, come up empty, and wait for it to pass. |
| **Flare & perfect flare** | Flare startles any hunter in range. Flare a dive inside 148 units for a perfect flare: longer stun, +150 score, a slow-motion beat, and a bright chime. |
| **Hunters** | Leg I: one goshawk. Leg II: goshawk + a stooping kestrel, gale lanes and rain. Leg III: storm lightning, the Warden (two flares drive it off for a bonus of 2,500 + 10% of your score), and the roost. Long Dusk cycles add a third hunter from leg four, speed hunters up, extend dives and bites, shorten flare stuns and make the Warden take two birds per pass. |
| **Wind lanes** | From leg II the upper and lower gale lanes push the star, the flock, and drifting comets in opposite directions. |
| **Roost** | For the final 14 seconds of leg III a great tree opens on the far ridge. Sweep the star into its branches and birds wheel inside, safe from the hunt; 80% lets dawn break early, but fewer than 45% at the last light means defeat. The HUD switches to roost fill with 45% and 80% markers and the roost-open hint states both targets; a roost failure gets its own defeat story and stats (Starlings aloft / In the branches / Dawn needs). The lure radius is 105 units and no longer carries an unattended star. |
| **The Warden** | Appears late in leg III (and every third Long Dusk leg). Two flares while it is near drive it off; otherwise it keeps diving and takes two birds per bite. Its reward grows with the run score. |
| **Medals & unlocks** | Dawnbringer, Cloudherd (1,850 peak), Chainkeeper (100 embers), Emberheart (at least 92% of 12+ spawned embers), Quick Hands (8 perfect flares), Keeper of Wings (dawn losing 35 or fewer), Long Night (5 Long Dusk legs), Daily Star. A first dawn no longer sweeps the board. Dawn unlocks Rose, 1,850 peak flock unlocks Tide (normalised so desktop and portrait pilots earn it consistently), and four Long Dusk legs unlock Dawn. Locked plumages stay focusable and reveal their criteria on focus or tap; medal chips reveal theirs on focus or tap. |
| **Share card** | Every run end can draw a 1200×630 canvas card (glass bird silhouette, score, medals, seed) to download as PNG, or copy a one-line result. No backend. |
| **Comfort** | Softer flashes, extra contrast and a calm sky live in the pause panel. `prefers-reduced-motion` softens flashes and removes grain automatically. |

## What is inside

| Path | Role |
| --- | --- |
| `blood/vesper.blood` | The whole game world in Blood: spatial-grid boids, orbit steering, fold/breath, embers, comets, murmuration shape slots, goshawk/kestrel/Warden state machines, gale lanes, roost banking, scoring, modes and win/loss rules. 27 unit tests; 0 lint findings. |
| `blood/vesper_tests.blood` | Deterministic Blood tests for spawn, replay, embers, combo decay, flare/cooldown, perfect flares, hawk predation, comets, murmuration guard, carry-over, roost threshold/defeat, Warden bite and bonus, kestrel, Long Dusk third hunter and cycle escalation, idle defeat, Daily Dusk seeding and resize. |
| `vesper.wasm` | Build output loaded by the page (`vesper.root`, `wasm32-unknown-unknown` cdylib, ~45 KB, zero imports). |
| `js/main.js` | App shell: Wasm bridge, seeds, modes, input (mouse/touch/keys/gamepad), HUD, overlays, particle/sprite effects, share card, audio cues, `localStorage` bests/unlocks/plumage/settings, adaptive quality, debug API (`window.vesper`). |
| `js/render.js` | WebGL2 renderer: procedural dusk-to-dawn sky, moon, ridges, mist, rain, lightning, roost tree, instanced birds read straight from Blood memory, three hawk species, additive sprites, vignette/grain. No textures or libraries. |
| `js/audio.js` | Web Audio synthesis: chord pad, wing-whirr and wind/rain layers driven by live intensity, pentatonic chimes, comets, perfect flares, murmuration swells, Warden growl/down, roost bells, thunder, horns, roost banking plucks. No samples. |
| `fonts/` | Instrument Serif, Instrument Sans and JetBrains Mono under the SIL Open Font License. |

## Design notes

- The renderer reads the active bird array as a `Float32Array` view over Wasm memory and uploads it as instance attributes each frame. HQ checks in QA measure real frame cost (uncapped rAF, headless macOS caps rAF to 30 Hz on battery): leg II gale ~3 ms, phone @2× ~2 ms, 2,400-bird stress ~3 ms average against a 16.7 ms 60 fps budget.
- The flock steers toward a moving orbit around the star, and the star's smoothed velocity is fed forward. During Fold the orbit tightens and the preferred radius collapses; during a murmuration each bird is handed a deterministic slot in a giant bird or tide silhouette; during the roost they stream into a halo inside the tree.
- An unattended star cannot win: wind only pushes while the player is actively steering, only the star collects embers, and the roost lure only reaches within 105 units. Adaptive quality uses measured CPU work plus frame-pacing jitter, ignores a steady 30 Hz display cadence, and floors at 0.72.
- Flock count is both score engine and health: embers add 8 (comets 18); a hunter bite removes one (the Warden takes two). At 200 or fewer, the flock can no longer hold its shape and the run ends; in campaign leg III the last light also requires at least 45% of the flock in the roost.
- Daily Dusk reseeds from the UTC date; every run reseeds the Blood RNG and resets sim time, so a Daily Dusk or `?seed=` flight is repeatable.

## Build

Requires Blood 0.0.25 (`https://github.com/anomalyco/blood`), `wasm-ld` and a `clang` with a WebAssembly backend.

```sh
export PATH="$HOME/.local/blood:/opt/homebrew/opt/llvm/bin:$PATH"
cd apps/vesper/blood
blood check
blood test
blood lint
blood build vesper.root -o ../vesper.wasm --cdylib --target wasm32-unknown-unknown
```

## QA

`scripts/vesper-qa.mjs` serves `apps/vesper` and drives real Chrome through 194 checks: real mouse, touch, keyboard and gamepad-only menu/flight/overlay flows (B never fires a flare); mode tabs; focusable locked plumages and medal criteria; Fold; flash/contrast/calm settings; pause focus trap; live resize; leg II rain/kestrel; Warden; roost; victory; share draw/copy/download; Long Dusk; Daily Dusk; defeat; unattended no-input defeats across desktop and portrait seeds; 320×568, 360×640, 568×320 and 667×375 layouts (title, clear, victory primary and every result action); a 1280×720 desktop title check keeping the three-step how-to visible; roost-failure copy/stats and 45%/80% HUD markers; Cloudherd/Tide parity on desktop and portrait; steady-30 Hz adaptive-quality guard; phone portrait/landscape; reduced motion; performance; stress; and the no-WebGL fallback.

```sh
NODE_PATH=/path/to/node_modules node scripts/vesper-qa.mjs
# screenshots + report.json land in qa-shots/vesper/
```

`window.vesper.advance(seconds, aimFn)` fast-forwards the same Blood world at 1/60 s without waiting on wall-clock time; that is how the deterministic full flights in QA are driven.
