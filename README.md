# oconeco-ui

The shared UI rules for every OconEco Spring Boot app: corpusminder, fand-app, SAMlytics,
civicstrata and spring-search-tempo.

| File | What it is |
|---|---|
| [docs/oconeco-ui-policy.md](docs/oconeco-ui-policy.md) | The decided policy and its decision log. **Source of truth.** |
| [docs/app-palettes.md](docs/app-palettes.md) | Each app's colours and theme support, plus the layout every app shares. |
| [skill/SKILL.md](skill/SKILL.md) | The `oconeco-web-ui` Claude skill: the working summary that every worker loads. |

## How it's used

- **The skill is loaded from here.** `~/.claude/skills/oconeco-web-ui` is a symlink to this
  repo's `skill/` directory, so editing `skill/SKILL.md` changes what every session loads.
  Commit the edit; an uncommitted change is live but unrecorded.
- **Each app's CLAUDE.md** points here in one line. App-specific UI docs stay in the app,
  for example corpusminder's `docs/design/ui-table-inventory.md` and `docs/ui-forms.md`.
- **Each app's `/admin/ui-kit` page** is the markup reference; this repo has no markup.
- **Discussion happens in corpusminder** (forum OconEco › IT/Apps on kdeyoga). Only decided
  rules land here, each with a row in the policy's decision log.
- **Implementation work** is filed as issues in the app repos. Epics for the shared layer
  live in corpusminder-spring, the prototype app: #1091 tables, #1324 edit in place,
  #1338 omnibar, #1339 spread to all apps, #1343 user signals.

Phase 5 (#1339) extracts the shared Thymeleaf/JS library; this repo is its intended home.

## History

Moved out of corpusminder-spring on 2026-10-15 (the policy was
`docs/design/oconeco-ui-policy.md` at commit e2ac8f39; earlier history is in that repo).
The skill was unversioned before this repo.
