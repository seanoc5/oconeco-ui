#!/usr/bin/env bash
# Usage: scripts/htmx-back-harness/run.sh [htmx versions...]   (default: 1.9.10 2.0.7 2.0.11)
# Needs node, google-chrome (or CHROME=/path), and network for the first run (npm + jsdelivr).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .cache out
[ -d node_modules/puppeteer-core ] || npm install --silent
VERSIONS=("$@"); [ ${#VERSIONS[@]} -gt 0 ] || VERSIONS=(1.9.10 2.0.7 2.0.11)
for v in "${VERSIONS[@]}"; do
  [ -s ".cache/htmx-$v.js" ] || curl -sfL -o ".cache/htmx-$v.js" "https://cdn.jsdelivr.net/npm/htmx.org@$v/dist/htmx.js"
  node harness.js "$v" > "out/$v.json"
done
node check.js $(printf 'out/%s.json ' "${VERSIONS[@]}")
