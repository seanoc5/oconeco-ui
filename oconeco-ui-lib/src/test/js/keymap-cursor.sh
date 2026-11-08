#!/usr/bin/env bash
# Runs keymap-cursor.html in headless Chrome and prints PASS/FAIL lines; exit 1 on any FAIL.
# tinykeys is not vendored in this repo, so fetch the pinned release into a temp dir and copy the
# UMD build next to the page for the run (removed afterwards).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp" "$here/tinykeys.umd.js"' EXIT
(cd "$tmp" && npm pack tinykeys@2.1.0 >/dev/null 2>&1 && tar xzf tinykeys-2.1.0.tgz)
cp "$tmp/package/dist/tinykeys.umd.js" "$here/tinykeys.umd.js"
out="$(google-chrome --headless=new --no-sandbox --disable-gpu --allow-file-access-from-files \
  --virtual-time-budget=5000 --dump-dom "file://$here/keymap-cursor.html" 2>/dev/null)"
res="$(echo "$out" | sed -n '/<pre id="out">/,/<\/pre>/p' | sed -e 's/<[^>]*>//g' -e 's/&gt;/>/g')"
echo "$res"
echo "$res" | grep -q '^FAIL' && exit 1
echo "$res" | grep -q 'DONE' || { echo "harness did not finish" >&2; exit 1; }
