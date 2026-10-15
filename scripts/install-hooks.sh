#!/usr/bin/env bash
# Install git hooks that re-sync the skill after every commit, merge and pull.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
for h in post-commit post-merge post-checkout; do
  printf '#!/usr/bin/env bash\nexec "%s/scripts/sync-skill.sh"\n' "$repo" > "$repo/.git/hooks/$h"
  chmod +x "$repo/.git/hooks/$h"
done
echo "oconeco-ui: hooks installed"
