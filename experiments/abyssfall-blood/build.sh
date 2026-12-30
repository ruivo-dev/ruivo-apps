#!/bin/sh
# Rebuild and test the Abyssfall Blood core. Requires the Blood toolchain
# (0.0.28 tested) and wasm-ld for the WebAssembly output.
#   BLOOD=/path/to/blood ./build.sh
set -eu
cd "$(dirname "$0")"
BLOOD="${BLOOD:-blood}"
"$BLOOD" check
"$BLOOD" test
"$BLOOD" build --release -o abyssfall-blood
"$BLOOD" build --release --emit cdylib --target wasm32-unknown-unknown -o bench.wasm
ls -l abyssfall-blood bench.wasm
