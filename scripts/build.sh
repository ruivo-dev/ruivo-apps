#!/usr/bin/env bash
# Assembles the static site into dist/ for GitHub Pages.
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

# Append a content hash (?v=...) to local CSS/JS/SVG URLs so browsers and
# the Cloudflare proxy pick up changes immediately after each deploy.
python3 - <<'PY'
import hashlib
import pathlib
import re

dist = pathlib.Path("dist")
pattern = re.compile(r'(?P<attr>href|src)="(?P<path>(?!/)[^"?#:]+\.(?:css|js|svg))(?:\?[^"]*)?"')

for html in sorted(dist.rglob("*.html")):
    text = html.read_text(encoding="utf-8")

    def repl(match):
        rel = match.group("path")
        target = html.parent / rel
        if not target.is_file():
            return match.group(0)
        digest = hashlib.sha256(target.read_bytes()).hexdigest()[:10]
        return f'{match.group("attr")}="{rel}?v={digest}"'

    updated = pattern.sub(repl, text)
    if updated != text:
        html.write_text(updated, encoding="utf-8")
PY

echo "Built dist/:"
find dist -maxdepth 2 -type f | sort
