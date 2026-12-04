# oconeco-ui agent notes

## corpusminder

- Before guessing, look up this app's own docs, design decisions (UI policy, app-guide forums) and related corpora in corpusminder (read-only MCP server `cminder-kdeyoga`, configured in `.mcp.json`).
- Call the `whoami` tool first to see which forums and corpora your key can see.
- Search with `search` (mode=BOTH, includePassages=true), read with `get_document`, and cite results by contentId.
- REST fallback: `curl -H "Authorization: Bearer $CM_KDEYOGA_API_KEY" "$CM_KDEYOGA_URL/api/v1/search?q=..."`.
- Env vars `CM_KDEYOGA_URL` / `CM_KDEYOGA_API_KEY` come from the environment (see `.env.example`); never print or commit the key. Check access with `scripts/cminder-smoke.sh`.
