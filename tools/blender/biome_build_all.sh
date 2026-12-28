#!/usr/bin/env bash
# Regenerate the Blood Summit Rush BIOME hero-asset pack end to end:
#   1. headless Blender builds + exports every biome GLB          (biome_assets.py)
#   2. stdlib Python converts GLBs -> compact JS ES modules      (biome_convert.py)
#   3. Node contract check of the biome runtime pack             (verify_biome.mjs)
#   4. headless Eevee preview renders + lineups into qa-shots    (biome_render_previews.py)
#
# Reuses apps/blood-summit-rush/render/assets/models/codec.js and materials.js
# without editing them; base hero pack pipeline is untouched.
#
# Usage:
#   tools/blender/biome_build_all.sh              # full rebuild + previews
#   SKIP_PREVIEWS=1 tools/blender/biome_build_all.sh
#   BLENDER=/path/to/blender tools/blender/biome_build_all.sh
#
# Single-asset iteration while modelling:
#   blender -b --factory-startup --python tools/blender/biome_assets.py -- --only needle_spire --verbose
#   python3 tools/blender/biome_convert.py
#   node tools/blender/verify_biome.mjs
#   blender -b --factory-startup --python tools/blender/biome_render_previews.py -- --only needle_spire --no-lineups
set -euo pipefail
cd "$(dirname "$0")/../.."

BLENDER="${BLENDER:-/opt/homebrew/bin/blender}"
if [ ! -x "$BLENDER" ]; then
  BLENDER="$(command -v blender || true)"
fi
if [ -z "$BLENDER" ] || [ ! -x "$BLENDER" ]; then
  echo "biome_build_all.sh: Blender not found (set BLENDER=/path/to/blender)" >&2
  exit 1
fi

LOG_DIR="qa-shots/blender/biome/logs"
mkdir -p "$LOG_DIR"

echo "== [1/4] Blender: build biome GLBs =="
if ! "$BLENDER" -b --factory-startup --python tools/blender/biome_assets.py > "$LOG_DIR/biome_build.log" 2>&1; then
  grep -E "^\[part\]|^\[biome\]|Error|Traceback" "$LOG_DIR/biome_build.log" || true
  echo "biome_build_all.sh: blender build failed (see $LOG_DIR/biome_build.log)" >&2
  exit 1
fi
grep -E "^\[biome\]" "$LOG_DIR/biome_build.log" || true

echo "== [2/4] Convert biome GLB -> JS runtime pack =="
python3 tools/blender/biome_convert.py | tee "$LOG_DIR/biome_convert.log"

echo "== [3/4] Verify biome runtime pack (Node) =="
node tools/blender/verify_biome.mjs | tee "$LOG_DIR/verify_biome.log"

if [ "${SKIP_PREVIEWS:-0}" != "1" ]; then
  echo "== [4/4] Blender: biome preview renders -> qa-shots/blender/biome/ =="
  if ! "$BLENDER" -b --factory-startup --python tools/blender/biome_render_previews.py > "$LOG_DIR/biome_previews.log" 2>&1; then
    grep -E "^\[preview\]|Error|Traceback" "$LOG_DIR/biome_previews.log" || true
    echo "biome_build_all.sh: blender preview render failed (see $LOG_DIR/biome_previews.log)" >&2
    exit 1
  fi
  grep -E "^\[preview\]" "$LOG_DIR/biome_previews.log" || true
fi
echo "Done."
