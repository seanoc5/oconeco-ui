#!/usr/bin/env bash
# Smoke test for the swarm-reader corpusminder key: /api/me plus one search (read-only calls only).
# Needs CM_KDEYOGA_URL and CM_KDEYOGA_API_KEY in the environment. Never prints the key.
set -u

for v in CM_KDEYOGA_URL CM_KDEYOGA_API_KEY; do
  if [ -z "${!v:-}" ]; then
    echo "FAIL: $v is not set (see .env.example)" >&2
    exit 2
  fi
done

BASE="${CM_KDEYOGA_URL%/}"
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT

# Key goes via a curl config on stdin so it never appears in argv.
call() { # $1 = path-and-query ; body -> $tmp, prints HTTP status
  printf 'header = "Authorization: Bearer %s"\n' "$CM_KDEYOGA_API_KEY" |
    curl -sS -K - -G -o "$tmp" -w '%{http_code}' --max-time 30 \
      --data-urlencode "${2:-_=1}" "$BASE$1" 2>/dev/null
}

code="$(call /api/me)"
case "$code" in
  200) ;;
  401|403) echo "FAIL: /api/me returned $code (key rejected or revoked)" >&2; exit 1 ;;
  *) echo "FAIL: /api/me returned '$code' (server unreachable or error)" >&2; exit 1 ;;
esac
echo "/api/me OK:"
jq -c 'del(.apiKey, .key, .token)' "$tmp" 2>/dev/null || cat "$tmp"

code="$(call /api/v1/search 'q=ui policy')"
case "$code" in
  200) echo "search OK (HTTP 200)" ;;
  401|403) echo "FAIL: search returned $code (key rejected)" >&2; exit 1 ;;
  *) echo "FAIL: search returned '$code'" >&2; exit 1 ;;
esac
