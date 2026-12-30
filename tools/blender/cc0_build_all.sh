#!/usr/bin/env bash
# Regenerate the Blood Summit Rush CC0-normalised prop pack end to end:
#   1. headless Blender normalises the raw CC0 scans -> GLBs   (cc0_normalize.py)
#   2. stdlib Python converts GLBs -> compact JS ES modules     (cc0_convert.py)
#   3. headless Blender normalises snow/ice textures (512px)   (cc0_textures.py)
#   4. Node contract + QA verification                         (verify_cc0.mjs)
#   5. headless Eevee previews + lineups                       (cc0_render_previews.py)
#
# Raw CC0 downloads are read (never re-downloaded) from the git-ignored cache
# at tools/cc0/raw (override with RAW_DIR=...). Base hero/biome packs, their
# materials.js/codec.js and docs are untouched.
#
# Usage:
#   tools/blender/cc0_build_all.sh                 # full rebuild + previews
#   SKIP_PREVIEWS=1 tools/blender/cc0_build_all.sh
#   BLENDER=/path/to/blender tools/blender/cc0_build_all.sh
#   RAW_DIR=/path/to/tools/cc0/raw tools/blender/cc0_build_all.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

BLENDER="${BLENDER:-/opt/homebrew/bin/blender}"
if [ ! -x "$BLENDER" ]; then
  BLENDER="$(command -v blender || true)"
fi
if [ -z "$BLENDER" ] || [ ! -x "$BLENDER" ]; then
  echo "cc0_build_all.sh: Blender not found (set BLENDER=/path/to/blender)" >&2
  exit 1
fi

RAW_DIR="${RAW_DIR:-/Users/ruivo/.t3/worktrees/repo/t3-90ced66e-f89cd4b575d0ecea/tools/cc0/raw}"
LOG_DIR="qa-shots/blender/cc0/logs"
mkdir -p "$LOG_DIR"

echo "== [1/5] Blender: normalise CC0 scans -> GLBs =="
if ! "$BLENDER" -b --factory-startup --python tools/blender/cc0_normalize.py -- --raw "$RAW_DIR" \
    > "$LOG_DIR/cc0_normalize.log" 2>&1; then
  grep -E "^\[cc0\]|Error|Traceback|  File " "$LOG_DIR/cc0_normalize.log" || true
  echo "cc0_build_all.sh: blender normalise failed (see $LOG_DIR/cc0_normalize.log)" >&2
  exit 1
fi
grep -E "^\[cc0\]" "$LOG_DIR/cc0_normalize.log" || true

echo "== [2/5] Convert CC0 GLB -> JS runtime pack =="
python3 tools/blender/cc0_convert.py | tee "$LOG_DIR/cc0_convert.log"

echo "== [3/5] Blender: normalise snow/ice textures (512px CC0) =="
if ! "$BLENDER" -b --factory-startup --python tools/blender/cc0_textures.py -- --raw "$RAW_DIR" \
    > "$LOG_DIR/cc0_textures.log" 2>&1; then
  grep -E "^\[cc0_tex\]|Error|Traceback|  File " "$LOG_DIR/cc0_textures.log" || true
  echo "cc0_build_all.sh: blender textures failed (see $LOG_DIR/cc0_textures.log)" >&2
  exit 1
fi
grep -E "^\[cc0_tex\]" "$LOG_DIR/cc0_textures.log" || true

echo "== [4/5] Verify CC0 runtime pack (Node) =="
node tools/blender/verify_cc0.mjs | tee "$LOG_DIR/verify_cc0.log"

if [ "${SKIP_PREVIEWS:-0}" != "1" ]; then
  echo "== [5/5] Blender: CC0 preview renders -> qa-shots/blender/cc0/ =="
  if ! "$BLENDER" -b --factory-startup --python tools/blender/cc0_render_previews.py \
      > "$LOG_DIR/cc0_previews.log" 2>&1; then
    grep -E "^\[preview\]|Error|Traceback|  File " "$LOG_DIR/cc0_previews.log" || true
    echo "cc0_build_all.sh: blender preview render failed (see $LOG_DIR/cc0_previews.log)" >&2
    exit 1
  fi
  grep -E "^\[preview\]" "$LOG_DIR/cc0_previews.log" || true
fi
echo "Done."
