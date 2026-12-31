#!/bin/sh
# Rebuild the Gloomfall Blood WebAssembly core (check + tests + game.wasm).
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.local/blood:$PATH"
export BLOOD_CC="${BLOOD_CC:-/opt/homebrew/opt/llvm/bin/clang}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-/opt/homebrew/bin/wasm-ld}"
BLOOD="${BLOOD:-blood}"
"$BLOOD" check
"$BLOOD" test
"$BLOOD" build --release --emit cdylib --target wasm32-unknown-unknown -o game.wasm
ls -l game.wasm
