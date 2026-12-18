#!/usr/bin/env bash
# Builds minified engine bundles for the open-world prototypes into vendor/.
# Engine packages are installed into the gitignored .cache/ directory so the
# repository never carries node_modules.
set -euo pipefail
cd "$(dirname "$0")"

CACHE="${ENGINE_CACHE:-.cache}"
ESBUILD_VERSION="0.25.2"

if [ ! -x "$CACHE/node_modules/.bin/esbuild" ]; then
  echo "installing engine packages into $CACHE ..."
  mkdir -p "$CACHE"
  [ -f "$CACHE/package.json" ] || printf '{ "private": true }\n' > "$CACHE/package.json"
  npm install --prefix "$CACHE" --no-audit --no-fund --no-save \
    three@0.187.0 \
    @babylonjs/core@9.40.0 \
    @babylonjs/loaders@9.40.0 \
    playcanvas@2.25.0 \
    "esbuild@$ESBUILD_VERSION"
fi

node build-bundles.mjs
