#!/bin/sh
# Rebuild EMBERWAKE's Blood WebAssembly core. Requires the Blood 0.0.25
# toolchain, Clang and wasm-ld. See README.md for env hints.
set -eu
cd "$(dirname "$0")"
blood test
blood build --target wasm32-unknown --emit cdylib -o game.wasm
ls -l game.wasm
