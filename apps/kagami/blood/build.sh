#!/bin/sh
# Build the KAGAMI 9.0 Blood simulation core.
# Requires the Blood 0.0.25 toolchain, Clang and wasm-ld.
set -eu
cd "$(dirname "$0")"

if [ -z "${BLOOD:-}" ]; then
  if [ -x /Users/ruivo/.local/blood/blood ]; then
    BLOOD=/Users/ruivo/.local/blood/blood
  else
    BLOOD=blood
  fi
fi
BLOOD_CC=${BLOOD_CC:-/opt/homebrew/opt/llvm/bin/clang}
BLOOD_WASM_LD=${BLOOD_WASM_LD:-/opt/homebrew/bin/wasm-ld}
export BLOOD_CC BLOOD_WASM_LD

"$BLOOD" test
"$BLOOD" check
"$BLOOD" lint
"$BLOOD" build --target wasm32-unknown-unknown --emit cdylib -o ../kagami.wasm
