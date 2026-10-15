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
rsync -a --delete "$repo/skill/" "$dest/"
echo "oconeco-ui: synced skill -> $dest ($(git -C "$repo" rev-parse --short HEAD))"
