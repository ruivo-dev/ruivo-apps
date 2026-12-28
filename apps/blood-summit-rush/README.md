# Blood Summit Rush

A wingsuit descent whose **entire simulation** is written in
[Blood](https://blood-lang.org) and compiled to a dependency-free WebAssembly
core (`game.wasm`, ~34 KB). The browser host is a thin WebGL2 renderer and UI.

## Layout

- `src/main.blood` — game state machine, energy-glide flight model, tricks and
  recovery, rings, surge, pillars/rotors, scoring, deterministic world and
  marshal layout, and 7 native Blood tests.
- `game.wasm` — committed release build of the Blood core (no imports).
- `main.js` — loads the core, feeds input (`tick(statePtr, 64, input, ax, ay, dt, outPtr, 256)`),
  raymarch-free WebGL2 renderer (procedural terrain mesh + instanced pines, sky
  shader with clouds/aurora/stars, additive ring/pillar/rotor/wingsuit FX,
  HDR bloom + chromatic aberration + speed blur post chain), WebAudio synthesis,
  and menus/HUD/touch controls.
- `index.html`, `styles.css`, `favicon.svg` — UI.

## Blood core API

```
reset(statePtr, len)            start a fresh 9,000 m run
to_menu(statePtr, len)          idle cinematic state
tick(statePtr, len, input, ax, ay, dt, outPtr, outLen) -> event bits
```

State is 64 `f32` slots owned by the host; the snapshot is 256 `f32` slots
(header + 16 rings + 16 obstacles). Input bits: tuck 1, flare 2, roll L/R 4/8,
flip front/back 16/32. Event bits: ring 1, risky 2, boost 4, landmark 8,
line 16, trick 32, crash 64, surge 128, finish 256, low-trick 512, combo 1024,
near-miss 2048.

## Build & test

Requires a Blood toolchain (`blood --version` = 0.0.25) plus Clang and
`wasm-ld` (on macOS: `export BLOOD_CC=/opt/homebrew/opt/llvm/bin/clang
BLOOD_WASM_LD=/opt/homebrew/opt/lld/bin/wasm-ld`).

```sh
sh build.sh
```

which runs `blood test` and rebuilds `game.wasm`:

```sh
blood test
blood build --target wasm32-unknown --emit cdylib -o game.wasm
```

The static site is produced by the repo's `scripts/build.sh`.

## Controls

- `↓/↑` or `S/W` — dive / pull up
- `←/→` or `A/D` — bank and turn
- `Space` hold — tuck (faster, steeper)
- `Shift` hold — flare (bleed speed, climb)
- `Q/E` — barrel roll, `Z/C` — front/back flip
- Mouse drag / touch drag steers; touch buttons on coarse pointers
- Gamepad: left stick steer, A tuck, B flare, LB/RB roll, X/Y flip, Start pause
- `Esc` pause, `R` restart on the summary

Rings pay chain multipliers, risky red gates pay more low, boost gates kick
speed, landmarks pay +score, surge auto-fires at full charge, and tricks pay a
low-altitude / combo / variety bonus while carrying a 1 s recovery cost.
