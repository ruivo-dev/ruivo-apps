#!/usr/bin/env bash
# Regenerate the Blood Summit Rush PILOT detail-kit pack end to end:
#   1. headless Blender builds + exports every pilot GLB         (pilot_kit.py)
#   2. stdlib Python converts GLBs -> compact JS ES modules      (pilot_convert.py)
#   3. Node contract check of the pilot runtime pack             (verify_pilot.mjs)
#   4. headless Eevee preview renders + assembly lineup          (pilot_render_previews.py)
#
# Reuses apps/blood-summit-rush/render/assets/models/codec.js and
# ../materials.js without editing them; the base hero pack and biome pack
# pipelines are untouched.
#
# Usage:
#   tools/blender/pilot_build_all.sh              # full rebuild + previews
#   SKIP_PREVIEWS=1 tools/blender/pilot_build_all.sh
#   BLENDER=/path/to/blender tools/blender/pilot_build_all.sh
#
# Single-asset iteration while modelling:
#   blender -b --factory-startup --python tools/blender/pilot_kit.py -- --only helmet_detail --verbose
#   python3 tools/blender/pilot_convert.py
#   node tools/blender/verify_pilot.mjs
#   blender -b --factory-startup --python tools/blender/pilot_render_previews.py -- --only helmet_detail --no-lineups
set -euo pipefail
cd "$(dirname "$0")/../.."

BLENDER="${BLENDER:-/opt/homebrew/bin/blender}"
if [ ! -x "$BLENDER" ]; then
  BLENDER="$(command -v blender || true)"
fi
if [ -z "$BLENDER" ] || [ ! -x "$BLENDER" ]; then
  echo "pilot_build_all.sh: Blender not found (set BLENDER=/path/to/blender)" >&2
  exit 1
fi

LOG_DIR="qa-shots/blender/pilot/logs"
mkdir -p "$LOG_DIR"

echo "== [1/4] Blender: build pilot GLBs =="
if ! "$BLENDER" -b --factory-startup --python tools/blender/pilot_kit.py > "$LOG_DIR/pilot_build.log" 2>&1; then
  grep -E "^\[part\]|^\[pilot\]|Error|Traceback" "$LOG_DIR/pilot_build.log" || true
  echo "pilot_build_all.sh: blender build failed (see $LOG_DIR/pilot_build.log)" >&2
  exit 1
fi
grep -E "^\[pilot\]" "$LOG_DIR/pilot_build.log" || true

echo "== [2/4] Convert pilot GLB -> JS runtime pack =="
python3 tools/blender/pilot_convert.py | tee "$LOG_DIR/pilot_convert.log"

echo "== [3/4] Verify pilot runtime pack (Node) =="
node tools/blender/verify_pilot.mjs | tee "$LOG_DIR/verify_pilot.log"

if [ "${SKIP_PREVIEWS:-0}" != "1" ]; then
  echo "== [4/4] Blender: pilot preview renders -> qa-shots/blender/pilot/ =="
  if ! "$BLENDER" -b --factory-startup --python tools/blender/pilot_render_previews.py > "$LOG_DIR/pilot_previews.log" 2>&1; then
    grep -E "^\[pilot-preview\]|Error|Traceback" "$LOG_DIR/pilot_previews.log" || true
    echo "pilot_build_all.sh: blender preview render failed (see $LOG_DIR/pilot_previews.log)" >&2
    exit 1
  fi
  grep -E "^\[pilot-preview\]" "$LOG_DIR/pilot_previews.log" || true
fi
echo "Done."
