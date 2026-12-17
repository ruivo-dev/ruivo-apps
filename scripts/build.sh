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

# Append a content hash (?v=...) to local CSS/JS/SVG URLs and JS module
# imports so browsers and the Cloudflare proxy pick up changes immediately
# after each deploy. JS hashes are dependency-aware: a change to world.js
# changes the hash of every module that imports it.
python3 - <<'PY'
import hashlib
import pathlib
import re

dist = pathlib.Path("dist").resolve()
html_pattern = re.compile(r'(?P<attr>href|src)="(?P<path>(?!/)[^"?#:]+\.(?:css|js|svg))(?:\?[^"]*)?"')
js_pattern = re.compile(
    r'^(?P<indent>[ \t]*)(?P<prefix>(?:import|export)\s+[^"\'\n]*?\bfrom\s*|import\s*)'
    r'(?P<quote>["\'])(?P<path>\.{1,2}/[^"\'?#]+\.js)(?:\?[^"\']*)?(?P=quote)',
    re.MULTILINE,
)

resolved_js = {}
visiting = set()


def process_js(path):
    path = path.resolve()
    if path in resolved_js:
        return resolved_js[path]
    if path in visiting:
        return path.read_text(encoding="utf-8"), hashlib.sha256(path.read_bytes()).hexdigest()[:10]
    visiting.add(path)
    text = path.read_text(encoding="utf-8")

    def js_repl(match):
        rel = match.group("path")
        target = (path.parent / rel).resolve()
        if target == path or not target.is_file() or not target.is_relative_to(dist):
            return match.group(0)
        _, digest = process_js(target)
        return f'{match.group("indent")}{match.group("prefix")}{match.group("quote")}{rel}?v={digest}{match.group("quote")}'

    updated = js_pattern.sub(js_repl, text)
    if updated != text:
        path.write_text(updated, encoding="utf-8")
    digest = hashlib.sha256(updated.encode("utf-8")).hexdigest()[:10]
    visiting.discard(path)
    resolved_js[path] = (updated, digest)
    return resolved_js[path]


for js in sorted(dist.rglob("*.js")):
    process_js(js)

for html in sorted(dist.rglob("*.html")):
    text = html.read_text(encoding="utf-8")

    def repl(match):
        rel = match.group("path")
        target = html.parent / rel
        if not target.is_file():
            return match.group(0)
        digest = hashlib.sha256(target.read_bytes()).hexdigest()[:10]
        return f'{match.group("attr")}="{rel}?v={digest}"'

    updated = html_pattern.sub(repl, text)
    if updated != text:
        html.write_text(updated, encoding="utf-8")
PY

echo "Built dist/:"
find dist -maxdepth 2 -type f | sort
