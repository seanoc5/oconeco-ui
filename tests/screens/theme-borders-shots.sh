#!/usr/bin/env bash
# Before/after screenshots of the theme tokens (issue #207): one table + one panel per theme,
# using themes.css from a git ref (before) and from the working tree (after). Needs google-chrome.
# Usage: tests/screens/theme-borders-shots.sh <out-dir> [base-ref=origin/main] [theme ...]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; repo="$(cd "$here/../.." && pwd)"
out="${1:?out dir}"; base="${2:-origin/main}"; shift 2 || true
themes=("$@"); [ ${#themes[@]} -gt 0 ] || themes=(charcoal ledger-green public-record-blue federal-teal slate-indigo night high-contrast)
css=oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css
mkdir -p "$out"; tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
git -C "$repo" show "$base:$css" > "$tmp/before.css"; cp "$repo/$css" "$tmp/after.css"
cp "$here/fixtures/theme-borders.html" "$tmp/page.html"
for t in "${themes[@]}"; do for v in before after; do
  google-chrome --headless=new --no-sandbox --disable-gpu --hide-scrollbars --window-size=1100,330 \
    --screenshot="$out/$t-$v.png" "file://$tmp/page.html?css=$v.css#$t" >/dev/null 2>&1
done; done
ls "$out"
