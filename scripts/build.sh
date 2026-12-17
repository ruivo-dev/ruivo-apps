#!/usr/bin/env bash
# Assembles the static site into dist/ for Cloudflare Pages.
#   portal/       -> home page at /
#   apps/<slug>/  -> app at /<slug>/
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf dist
mkdir -p dist

cp -R portal/. dist/

for app in apps/*/; do
  [ -f "${app}index.html" ] || continue
  slug="$(basename "$app")"
  mkdir -p "dist/$slug"
  cp -R "${app}." "dist/$slug/"
done

echo "Built dist/:"
find dist -maxdepth 2 -type f | sort
