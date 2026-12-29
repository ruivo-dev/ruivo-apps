#!/bin/sh
# Rebuild DOMAIN EXPANSION's Blood WebAssembly core. Requires the Blood 0.0.25
# toolchain, Clang and wasm-ld. See README.md for env hints.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.local/blood:$PATH"
export BLOOD_CC="${BLOOD_CC:-/opt/homebrew/opt/llvm/bin/clang}"
export BLOOD_WASM_LD="${BLOOD_WASM_LD:-/opt/homebrew/bin/wasm-ld}"
blood test
blood build --target wasm32-unknown --emit cdylib -o game.wasm
ls -l game.wasm
