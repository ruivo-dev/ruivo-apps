#!/usr/bin/env bash
# Regenerate the Blood Summit Rush WINGSUIT kit pack end to end:
#   1. headless Blender builds + exports every wingsuit GLB   (wingsuit_kit.py)
#   2. stdlib Python converts GLBs -> compact JS ES modules  (wingsuit_convert.py)
#   3. Node contract check of the wingsuit runtime pack      (verify_wingsuit.mjs)
#   4. headless Eevee preview renders + full flyer assembly  (wingsuit_render_previews.py)
#
# Reuses apps/blood-summit-rush/render/assets/models/codec.js and
# ../materials.js + ../pilot/materials.js without editing them; the base hero,
# biome, pilot and CC0 pack pipelines are untouched.
#
# Usage:
#   tools/blender/wingsuit_build_all.sh              # full rebuild + previews
#   SKIP_PREVIEWS=1 tools/blender/wingsuit_build_all.sh
#   BLENDER=/path/to/blender tools/blender/wingsuit_build_all.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

BLENDER="${BLENDER:-/opt/homebrew/bin/blender}"
if [ ! -x "$BLENDER" ]; then
  BLENDER="$(command -v blender || true)"
fi
if [ -z "$BLENDER" ] || [ ! -x "$BLENDER" ]; then
  echo "wingsuit_build_all.sh: Blender not found (set BLENDER=/path/to/blender)" >&2
  exit 1
fi

LOG_DIR="qa-shots/blender/wingsuit/logs"
mkdir -p "$LOG_DIR"

echo "== [1/4] Blender: build wingsuit GLBs =="
if ! "$BLENDER" -b --factory-startup --python tools/blender/wingsuit_kit.py > "$LOG_DIR/wingsuit_build.log" 2>&1; then
  grep -E "^\[wingsuit\]|Error|Traceback" "$LOG_DIR/wingsuit_build.log" || true
  echo "wingsuit_build_all.sh: blender build failed (see $LOG_DIR/wingsuit_build.log)" >&2
  exit 1
fi
grep -E "^\[wingsuit\]" "$LOG_DIR/wingsuit_build.log" || true

echo "== [2/4] Convert wingsuit GLB -> JS runtime pack =="
python3 tools/blender/wingsuit_convert.py | tee "$LOG_DIR/wingsuit_convert.log" | grep -E "total base64|wrote index" || true

echo "== [3/4] Verify wingsuit runtime pack (Node) =="
node tools/blender/verify_wingsuit.mjs | tee "$LOG_DIR/verify_wingsuit.log" | tail -2

if [ "${SKIP_PREVIEWS:-0}" != "1" ]; then
  echo "== [4/4] Blender: wingsuit preview renders -> qa-shots/blender/wingsuit/ =="
  if ! "$BLENDER" -b --factory-startup --python tools/blender/wingsuit_render_previews.py > "$LOG_DIR/wingsuit_previews.log" 2>&1; then
    grep -E "^\[wingsuit-preview\]|^\[pilot-preview\]|Error|Traceback" "$LOG_DIR/wingsuit_previews.log" || true
    echo "wingsuit_build_all.sh: blender preview render failed (see $LOG_DIR/wingsuit_previews.log)" >&2
    exit 1
  fi
  grep -E "^\[wingsuit-preview\]" "$LOG_DIR/wingsuit_previews.log" || true
fi
echo "Done."
