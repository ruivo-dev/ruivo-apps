#!/bin/sh
# Rebuild the Blood WebAssembly core: check + tests + game.wasm.
# Requires the Blood 0.0.28 toolchain and wasm-ld (blood build handles it).
set -eu
cd "$(dirname "$0")"
BLOOD="${BLOOD:-blood}"
"$BLOOD" check
"$BLOOD" test
"$BLOOD" build --release --emit cdylib --target wasm32-unknown-unknown -o game.wasm
ls -l game.wasm
