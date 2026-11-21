#!/usr/bin/env bash
# Copy skill/ into ~/.claude/skills/oconeco-web-ui as real files (not a symlink).
# Swarm worker containers mount only ~/.claude and the project dir, so a symlink
# pointing back into this repo would dangle there. Run by the post-commit and
# post-merge hooks (scripts/install-hooks.sh); safe to run by hand.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
dest="${OCONECO_SKILL_DEST:-$HOME/.claude/skills/oconeco-web-ui}"
[ -L "$dest" ] && rm "$dest"
mkdir -p "$dest"
rsync -a --delete --exclude reference "$repo/skill/" "$dest/"
# The policy docs ride along as skill reference files: workers in containers can't
# read this repo directly, but they can read anything under ~/.claude.
mkdir -p "$dest/reference"
# docs/proposals/ holds undecided reviews; workers must not load them as rules.
rsync -a --delete --exclude proposals "$repo/docs/" "$dest/reference/"
echo "oconeco-ui: synced skill -> $dest ($(git -C "$repo" rev-parse --short HEAD))"
