#!/usr/bin/env bash
# Regenerate the Blood Summit Rush Blender hero-asset pack end to end:
#   1. headless Blender builds + exports every GLB           (build_assets.py)
#   2. stdlib Python converts GLBs -> compact JS ES modules  (glb_to_js.py)
#   3. Node contract check of the runtime pack               (verify_models.mjs)
#   4. headless Eevee preview renders + lineups              (render_previews.py)
#
# Usage:
#   tools/blender/build_all.sh              # full rebuild + previews
#   SKIP_PREVIEWS=1 tools/blender/build_all.sh
#   BLENDER=/path/to/blender tools/blender/build_all.sh
#
# Single-asset iteration while modelling:
#   blender -b --factory-startup --python tools/blender/build_assets.py -- --only fan_blade --verbose
#   python3 tools/blender/glb_to_js.py
#   node tools/blender/verify_models.mjs
#   blender -b --factory-startup --python tools/blender/render_previews.py -- --only fan_blade --no-lineups
set -euo pipefail
cd "$(dirname "$0")/../.."

BLENDER="${BLENDER:-/opt/homebrew/bin/blender}"
if [ ! -x "$BLENDER" ]; then
  BLENDER="$(command -v blender || true)"
fi
if [ -z "$BLENDER" ] || [ ! -x "$BLENDER" ]; then
  echo "build_all.sh: Blender not found (set BLENDER=/path/to/blender)" >&2
  exit 1
fi

echo "== [1/4] Blender: build GLBs =="
"$BLENDER" -b --factory-startup --python tools/blender/build_assets.py 2>&1 | grep -E "^\[build\]|Error|Traceback" || true

echo "== [2/4] Convert GLB -> JS runtime pack =="
python3 tools/blender/glb_to_js.py

echo "== [3/4] Verify runtime pack (Node) =="
node tools/blender/verify_models.mjs

if [ "${SKIP_PREVIEWS:-0}" != "1" ]; then
  echo "== [4/4] Blender: preview renders -> qa-shots/blender/ =="
  "$BLENDER" -b --factory-startup --python tools/blender/render_previews.py 2>&1 | grep -E "^\[preview\]|Error|Traceback" || true
fi
echo "Done."
