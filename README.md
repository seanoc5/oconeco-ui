# oconeco-ui

The shared UI rules for every OconEco Spring Boot app: corpusminder, fand-app, SAMlytics,
civicstrata and spring-search-tempo.

| File | What it is |
|---|---|
| [docs/ui-charter.md](docs/ui-charter.md) | **Start here.** The one-page, plain-English, human-owned top layer of all UI guidance; it wins on conflict. A standalone starter page for apps without the library: [docs/ui-charter-reference.html](docs/ui-charter-reference.html). |
| [docs/oconeco-ui-policy.md](docs/oconeco-ui-policy.md) | The decided policy and its decision log. The detailed source of truth beneath the Charter. |
| [docs/tailwind-4.md](docs/tailwind-4.md) | Tailwind 4, the CSS standard for every app: entry stylesheet shape, renames, build, migration checklist. |
| [docs/app-palettes.md](docs/app-palettes.md) | Each app's colours and theme support, plus the layout every app shares. |
| [docs/display-taxonomy.md](docs/display-taxonomy.md) | Origin / standing / audience cues and the Clean / Detailed display mode: the look, the CSS and the fragments (adopted 2026-11-08 as an opt-in convention). |
| [docs/citation-snapshots.md](docs/citation-snapshots.md) | Cross-app contract for `/cite/{id}` citation snapshots: frozen numbers with vintage, source and method that corpusminder can footnote (proposed spec, not UI). |
| [skill/SKILL.md](skill/SKILL.md) | The `oconeco-web-ui` Claude skill: the working summary that every worker loads. |
| [docs/proposals/](docs/proposals) | Reviews and proposals awaiting a decision. **Not policy**; decided items move into the policy's decision log. |
| [oconeco-ui-lib/](oconeco-ui-lib) | The shared library: Thymeleaf fragments, JS and the Kotlin table/keymap kit. Apps use it as a git submodule; see [docs/oconeco-ui-lib.md](docs/oconeco-ui-lib.md). |

## How it's used

- **The skill is edited here.** `~/.claude/skills/oconeco-web-ui` is a real copy of `skill/`,
  refreshed by git hooks after every commit, merge and checkout (`scripts/sync-skill.sh`). It
  is a copy, not a symlink, because swarm worker containers mount only `~/.claude` and the
  project directory, so a link back into this repo would dangle there. After cloning, run
  `scripts/install-hooks.sh` once. Never edit the copy: the next commit overwrites it.
- **Each app's CLAUDE.md** points here in one line. App-specific UI docs stay in the app,
  for example corpusminder's `docs/design/ui-table-inventory.md` and `docs/ui-forms.md`.
- **Each app's `/admin/ui-kit` page** is the markup reference. The shared fragments and JS
  live in `oconeco-ui-lib/`; each app pins a commit of this repo as a submodule at `oconeco-ui/`.
  Build and test the library here with `./gradlew :oconeco-ui-lib:test`.
- **Discussion happens in corpusminder** (forum OconEco › IT/Apps on kdeyoga). Only decided
  rules land here, each with a row in the policy's decision log.
- **Implementation work** is filed as issues in the app repos. Epics for the shared layer
  live in corpusminder-spring, the prototype app: #1091 tables, #1324 edit in place,
  #1338 omnibar, #1339 spread to all apps, #1343 user signals.

Phase 5 (#1339) moved the shared Thymeleaf/JS library here from corpusminder-spring.

## History

Moved out of corpusminder-spring on 2026-10-15 (the policy was
`docs/design/oconeco-ui-policy.md` at commit e2ac8f39; earlier history is in that repo).
The skill was unversioned before this repo.
