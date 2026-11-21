#!/usr/bin/env bash
# Copy skill/ into ~/.claude/skills/oconeco-web-ui as real files (not a symlink).
# Swarm worker containers mount only ~/.claude and the project dir, so a symlink
# pointing back into this repo would dangle there. Run by the post-commit and
# post-merge hooks (scripts/install-hooks.sh); safe to run by hand.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
dest="${OCONECO_SKILL_DEST:-$HOME/.claude/skills/oconeco-web-ui}"
# The hooks run this script from the main checkout in every worktree, and git exports
# GIT_DIR/GIT_WORK_TREE to hooks, so drop them: the copy is always taken from $repo,
# and the branch and commit reported below must be $repo's too, not the worktree's.
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
# Only main publishes the skill. If the main checkout is on another branch, every
# session would get that branch's rules. OCONECO_SKILL_FORCE=1 overrides (to try a
# skill change before it merges).
branch="$(git -C "$repo" rev-parse --abbrev-ref HEAD)"
if [ "$branch" != "main" ] && [ "${OCONECO_SKILL_FORCE:-}" != "1" ]; then
  echo "oconeco-ui: skill not synced ($repo is on '$branch', not main; OCONECO_SKILL_FORCE=1 overrides)"
  exit 0
fi
[ -L "$dest" ] && rm "$dest"
mkdir -p "$dest"
rsync -a --delete --exclude reference "$repo/skill/" "$dest/"
# The policy docs ride along as skill reference files: workers in containers can't
# read this repo directly, but they can read anything under ~/.claude.
mkdir -p "$dest/reference"
# docs/proposals/ holds undecided reviews; workers must not load them as rules.
rsync -a --delete --exclude proposals "$repo/docs/" "$dest/reference/"
echo "oconeco-ui: synced skill -> $dest ($(git -C "$repo" rev-parse --short HEAD))"
