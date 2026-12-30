# Abyssfall Blood benchmark runs (2026-12-30)

- `bench-2026-12-30-browser.json` — Chromium 200 trials × 6 drops × 10 stages,
  7 interleaved reps. JS median 1883.7 ms, Blood/WASM median 675.5 ms
  (2.79× faster). WASM 39,597 B.
- Blood native CLI (`./abyssfall-blood run 200 6`, 5 runs): 581, 523, 516, 522,
  708 ms → median 523 ms. Same checksum as WASM: 9277561600274395185.
- Blood native build: `blood build --release` → 246 KB binary (no runtime
  dependencies beyond libc).
