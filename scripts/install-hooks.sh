#!/usr/bin/env bash
# Install git hooks that re-sync the skill after every commit, merge and pull.
# Hooks live in the shared .git/hooks, so worktrees and worker containers run
# them too. Where sync-skill.sh is absent (containers that do not mount the
# main checkout) the hook exits 0 silently; only the main checkout syncs.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
for h in post-commit post-merge post-checkout; do
  printf '#!/usr/bin/env bash\n[ -x "%s/scripts/sync-skill.sh" ] || exit 0\nexec "%s/scripts/sync-skill.sh"\n' "$repo" "$repo" > "$repo/.git/hooks/$h"
  chmod +x "$repo/.git/hooks/$h"
done
echo "oconeco-ui: hooks installed"
