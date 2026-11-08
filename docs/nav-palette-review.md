# Cross-app review: menus, page actions and Ctrl-K (2026-11-08)

Review for oconeco-ui issue #1. It inventories how each OconEco app builds its menu and its Ctrl-K palette, records what the review found, and feeds the shared rules in `oconeco-ui-policy.md` section 8, "Navigation registry and the palette". The per-app implementation issues are listed at the end.

**Method.** Read from templates, registries and palette code on each app's default branch (`master`), as the operator ruled on 2026-11-08: no app was started or browsed. Commits read: corpusminder-spring `9cf4f5f`, SAMlytics `8d36cdd`, civicstrata `ef9bbf6`, fand-app `3d1304c`. Where a template cannot settle a question (for example whether a synonym is found at runtime) it is an open question in section C, and again in that app's issue. Matching verdicts below come from reading each palette's matching code, not from running it.

Word used throughout: **palette** is the Ctrl-K list; **registry** is the one list the menu and palette should both be built from.

## A. Findings across the apps

- **A1. Only fand-app has a registry that feeds both menu and palette, and it covers pages only.** fand-app fixed its drift in PR #1663 (fand-app#1661, closed 2026-10-16): 38 entries in `NavRegistry`, each with description and keywords. corpusminder has a database registry. SAMlytics and civicstrata have no registry; each builds the palette by reading its own rendered sidebar.
- **A2. The two Bootstrap apps cannot be found by synonym.** Their palette entries are only a label and a section name, and a query must be a substring of one of those two. "reload", "refresh" or "who can log in" find nothing even when the right page is in the menu. This is the same class of failure as fand-app#1661.
- **A3. The shared palette matcher cannot take two words.** The lib's `command-palette.js` (used by corpusminder) tests the whole typed text as one substring per field. "mat ref" does not match "Materialize Refresh" there; fand-app's `score()` splits the query and requires every word to match, so it does. fand-app's version also ranks label above keyword above description with word-prefix matching; the lib's ranks by field weight only. The lib should adopt fand-app's `score()`.
- **A4. No app puts page actions in the palette.** The brief's own examples ("Refresh All", "Run check now") are buttons on fand-app's Materialize Refresh page; nothing finds them by name. Counting only job-style form targets with no record id in the URL, there are roughly 26 in fand-app, 22 in corpusminder, 12 in SAMlytics and 34 in civicstrata (a regex count over templates; treat as order of magnitude).
- **A5. SAMlytics shows four admin-only links to every role, and its palette copies them.** Job Dashboard, SAM.gov Status, Solr Admin / Reindex and Actuator Links (Debugging) sit in sidebar items with no role gate, while the security config sends everything under `/admin/**` and `/actuator/**` to ADMIN only. A non-admin sees them in the menu and in Ctrl-K, and gets a 403 on click. The code comment on the focused-link list already notes the batch link as a known gap.
- **A6. fand-app's menu and palette cannot drift, but its palette still reads old database rows.** About 14 stored rows (the Key Outputs hub pages, `/overview`, `/guide`, `/comments`, `/crawler`, `/catalog/detail`, `/country/USA`) still feed `/api/palette` because no registry entry covers them. In addition, at least 12 pages that have their own template have neither a menu entry nor a registry entry: `/admin/corpusminder`, `/admin/doc-search-shadow`, `/admin/john-conflicts`, `/admin/display-parity`, `/admin/published-parity`, `/doctrine`, `/challenges`, `/challenges/methods`, `/coverage/checks`, `/coverage/discrepancy`, `/coverage/inspector` and `/parity/pedigree`. A looser route scan finds about 30 more candidates (the `/refresh-check/*` and other `/parity/*` pages among them) that a coverage test would sort into pages and sub-pages. Some are linked from other pages; none is reachable from Ctrl-K by name.
- **A7. corpusminder is the only app that tests page coverage.** `NavEntryCoverageTest` fails the build when a full-page route has neither a `nav_entries` row nor a commented allowlist entry (47 allowlisted routes today, each with a reason). The other three apps have no equivalent. corpusminder's weak spot is keywords: its own migration V314 says "most pre-existing rows have none", and the palette's ranking puts keywords second.
- **A8. Two apps register Ctrl-K with their own key listener.** SAMlytics (`command-palette.js`, `keydown` handler) and civicstrata (`command-palette.ts`, `keydown` handler) bypass `keymap.js`, against policy section 4. fand-app registers `$mod+K` through the keymap.
- **A9. Ambiguous labels need a palette label.** civicstrata has "Voters" three times (browse, import, export), "Parcels by Use" twice, and bare "List" and "Overview"; fand-app has two pages called "Methodology". fand-app solved it with an optional `paletteLabel` ("Methodology (guide)"); civicstrata's palette shows the section name beside the label instead, which works until two sections share a name.
- **A10. civicstrata's menu is stricter than its URL rules in two places, harmlessly.** Database (`/admin/database`, GET open to POWER_USER) and Jobs (`/admin/jobs`, POWER_USER) show only to ADMIN. A registry would make this a visible per-entry choice instead of a markup accident.

## B. Per-app inventory

### B1. fand-app (Kotlin `NavRegistry`, 38 entries, Tailwind + daisyUI)

How it is built: `NavRegistry.entries` renders the sidebar (`layout.html`) and, through `PaletteNav`, `GET /api/palette`. Role comes from one `NavViewer` (admin "view as" included). The palette always uses the Complete set. Stored `command_palette_entry` rows add pages the registry lacks; construct entries (`ConstructCrosswalkService`) are appended. Matching is `score()` in `fragments/command-palette.html`, run by `PaletteScoreTest`. Tests: `CommandPaletteControllerTest` (sidebar equals palette per role), `PaletteNavRegistryMigrationTest`.

Ctrl-K finds every entry below by **label** (yes), by **prefix** (yes: label prefix and word prefix both score) and by **synonym only when the synonym is in the entry's keywords**; the last column shows two such synonyms taken from the keywords. "Role" is the registry audience (route-to-role itself lives in `SecurityConfig`).

| Section | Label | Path | Role | Sample synonym that is found |
|---|---|---|---|---|
| (loose link) | Help | `/getting-started` | everyone | getting, started |
| (loose link) | Tips | `/tips` | everyone | how-to, howto |
| (loose link) | Keyboard shortcuts (palette only) | `/shortcuts` | everyone | keys, hotkeys |
| (loose link) | About (palette only) | `/about` | everyone | info, version |
| (loose link) | Dashboard | `/` | everyone | home, main |
| (loose link) | Who are you? | `/personas` | everyone | persona, audience |
| (loose link) | Agent Chat | `/agent` | everyone | assistant, chatbot |
| Explore Data | FAND Explorer | `/explorer` | everyone | globe, world |
| Explore Data | Countries | `/countries` | everyone | country, list |
| Explore Data | Commonwealth Ledger | `/ledger/USA` | everyone | united, states |
| Explore Data | Fact Browser | `/catalog` | everyone | catalog, data |
| Explore Data | What Hierarchy | `/what` | everyone | tree, codes |
| Explore Data | Geography | `/geography` | everyone | region, state |
| Explore Data | Coverage | `/coverage` | everyone | matrix, year |
| Reference | Constructs | `/constructs` | everyone | construct, equation |
| Reference | Accepted Values | `/accepted-values/hydropower` | everyone | pinned, golden |
| Reference | Documents | `/documents` | everyone | docs, library |
| Reference | Data Authorities | `/authorities` | everyone | authority, agency |
| Reference | Methodology | `/guide/methodology` | everyone | method, approach |
| Reference | Glossary | `/glossary` | everyone | term, abbreviation |
| Reference | Heterodox Corrections | `/heterodox` | everyone | adjustments, critique |
| Data Quality | Methodology | `/methodology` | power user+ | scenario, scenarios |
| Data Quality | Sources | `/sources` | power user+ | source, document |
| Data Quality | Data Quality Grid | `/data-quality` | power user+ | trust, vetted |
| Data Quality | Coverage Map | `/coverage/map` | power user+ | implementation, status |
| Data Quality | Coverage by File | `/coverage/files` | power user+ | files, john |
| Reviewer Workspace | Working Papers | `/reviewers` | reviewer | reviewers, reviewer |
| Data Ops | Batch Jobs | `/data` | admin | import, ingest |
| Data Ops | Load Runbook | `/data/load` | admin | steps, procedure |
| Data Ops | Materialize Refresh | `/admin/refresh` | admin | reload, refresh-all |
| Data Ops | Pipeline Status | `/admin/pipeline-status` | admin | stale, load |
| Data Ops | Manifest Verify | `/admin/verify` | admin | check, validate |
| Data Ops | Full Load | `/admin/full-load` | admin | everything, load-all |
| System | Users | `/users` | admin | user, account |
| System | Settings | `/admin/settings` | admin | config, configuration |
| System | System Health | `/admin/system` | admin | status, monitoring |
| System | Scheduled Jobs | `/admin/scheduled-jobs` | admin | schedule, cron |
| System | Agent Evals | `/admin/eval` | admin | eval, evaluation |

Stored rows still read by the palette and not in the registry (from migrations V34, V36, V53 and V232 minus the deletions in V120, V200, V208, V224 and V242; the live table can differ): `/outputs/natural-capital`, `/outputs/us-subnational`, `/outputs/country-balance-sheet`, `/outputs/scenario-matrix`, `/outputs/world-wealth-table`, `/outputs/matched-model`, `/outputs/sensitivity-profile`, `/outputs/hr-crosscheck`, `/overview`, `/guide`, `/comments`, `/crawler`, `/catalog/detail`, `/country/USA`.

**Page actions (none in the palette).** Job triggers in templates, with the page that hosts them: Refresh All (`/admin/refresh`, button posting to `/admin/refresh-ui/all`), Run check now (`/admin/refresh`, `/admin/refresh-ui/completeness-check`), Full Load run (`/admin/full-load`), Run all and Run (`/data/load`), batch Run (`/data`), CorpusMinder sync (`/admin/corpusminder`), shadow search run (`/admin/doc-search-shadow`), manifest verify run (`/admin/verify`), pedigree and gold parity runs (`/parity/*`), doctrine ingest (`/doctrine`), glossary sync from FAND guide (`/glossary`), eval run (`/admin/eval`), source upload (`/sources`), clone scenario (`/methodology`). Roles: ADMIN for the admin pages; the rest follow their host page.

### B2. corpusminder (database `nav_entries`, Tailwind 3.4)

How it is built: rows in `nav_entries` (fields: slug, name, summary, route, section, tier FOCUSED/COMPLETE/RETIRED, minRole GUEST..SYSTEM, guestVisible, keywords, description, notes, parent), seeded and changed only by Flyway migrations and editable at `/admin/navigation`. `NavRegistryService` builds the sidebar and `GET /api/nav/palette` (ETag by registry version and viewer rank; RETIRED shown to ADMIN only). The palette script is the lib's `command-palette.js`. Entity jump (`/api/nav/palette/entities`) adds records. Other apps can push their own entries through `PUT /api/nav/{app}/entries` (docs/nav-menu-intake.md), which feeds corpusminder's guide corpus, not the other apps' palettes.

About 90 distinct routes appear in nav migrations; 47 more full-page routes are allowlisted with a reason in `NavEntryCoverageTest`. A per-entry table is not reproducible from templates: the live rows are the result of dozens of migrations (inserts, renames, retirements). Verdicts from the matching code:

| Question | Verdict |
|---|---|
| Finds by label? | Yes: substring of `name`, prefix scores double. |
| Finds by a prefix of the label? | Yes. |
| Finds by a two-word prefix such as "mat ref"? | No: the whole text is one substring per field (finding A3). |
| Finds by an obvious synonym? | Only if the synonym is in `keywords`, `summary` or `description`. Keywords are required on rows added since V314; older rows are unknown (open question C1). |
| Role gating matches sidebar? | Yes: one service, `minRole`, tier and guest flag (`NavRegistryServicePaletteFilterTest`, `NavPaletteSecurityIntegrationTest`). |

**Page actions (none in the palette).** Examples: reindex, paragraph-chunk rebuild and distinctiveness recompute on a corpus (`/corpora/{id}/process/*`), term-triage recompute (`/admin/term-triage/distinctiveness/recompute`), concept embeddings backfill (`/admin/concepts/embeddings/backfill`), concept-match benchmark run, Solr parity check (`/admin/batch/solr/parity-check`), stop batch (`/admin/batch/stop`), fand vocabulary import. Many are per-corpus (carry an id) and so belong on the record's page, not the palette.

### B3. SAMlytics (Thymeleaf sidebar, Bootstrap 5)

How it is built: `layouts/fragments/sidebar-nav.html` is the menu and the only list; Focused links come from `SidebarNav.focusedUrls`; role gating is `sec:authorize` in the template (one item has it). `CommandPaletteService` renders that same fragment in Complete mode, reads the links with Jsoup and serves `GET /api/nav/command-palette` as `{label, url, section}`. `command-palette.js` filters by substring of label or section, in menu order, no ranking. Tests: `CommandPaletteServiceTest`, `CommandPaletteControllerIntegrationTest`, `SidebarNavFocusedUrlsMatchTemplateTest`.

Verdicts from the matching code, the same for every row: finds by **label** yes, by **prefix** yes (substring of label or section), by **synonym** no (there is no keyword field; only words that happen to be in the label or the section name match, for example "reindex" finds Solr Admin / Reindex because the label says so). 25 menu links in all.

| Section (toggle text) | Label | Path | Role that the URL requires | Menu shows it to |
|---|---|---|---|---|
| (loose) | Help | `/help` | any signed-in | all |
| NAICS Codes | List NAICS Codes | `/naics-codes/` | any signed-in | all |
| NAICS Codes | Upload NAICS Codes | `/naics-codes/upload` | any signed-in | all |
| Opportunities | List Opportunities | `/opportunities/` | any signed-in | all |
| Opportunities | Import Opportunities | `/opportunities/import` | any signed-in | all |
| (loose) | Favorites | `/favorites` | any signed-in | all |
| (loose) | Reminders | `/reminders` | any signed-in | all |
| Content Chunks | List Content Chunks | `/contentChunks/` | any signed-in | all |
| Interest Profiles | Profiles | `/interest-profiles` | any signed-in | all |
| Classification | Rules | `/classification/rules` | any signed-in | all |
| Classification | Test Rules | `/classification/rules/test` | any signed-in | all |
| Batch Jobs | Job Dashboard | `/admin/batch/` | **ADMIN** | **all (mismatch, A5)** |
| Batch Jobs | SAM.gov Status | `/admin/samgov-status` | **ADMIN** | **all (mismatch, A5)** |
| Admin | User Management | `/admin/users` | ADMIN | ADMIN |
| Admin | CorpusMinder Exports | `/admin/corpusminder-exports` | ADMIN | ADMIN |
| Admin | Category Outliers | `/admin/category-outliers` | ADMIN | ADMIN |
| Admin | Term Triage | `/admin/term-triage` | ADMIN | ADMIN |
| Admin | App Info | `/admin/app-info` | ADMIN | ADMIN |
| Admin | System Health | `/actuator` | ADMIN | ADMIN |
| Solr Search | Solr Admin / Reindex | `/admin/solr/` | **ADMIN** | **all (mismatch, A5)** |
| Solr Search | Solr Search | `/solr` | any signed-in | all |
| Unified Search | Multi-Method Search | `/search/` | any signed-in | all |
| Unified Search | Search Compare | `/search/compare` | any signed-in | all |
| Unified Search | Actuator Links (Debugging) | `/actuator` | **ADMIN** | **all (mismatch, A5)**; same target as System Health |

Pages with no menu entry and so no palette entry: `/admin/ui-kit`, the opportunity date-backfill page under `/admin/opportunities`, `/opportunities/search/fts`, `/search/postgres`, and the profile, settings and change-password pages (reachable from the profile card, not from Ctrl-K).

**Page actions (none in the palette).** Reindex all, opportunities and NAICS (`/admin/solr/reindex/*`, on `/admin/solr`), run pipeline and import CSV (`/admin/batch`), term-triage trigger (`/admin/term-triage`), CorpusMinder export trigger and backfill (`/admin/corpusminder-exports`), category-outlier run (`/admin/category-outliers`), import opportunities and upload NAICS (the pages already in the menu). All ADMIN except the imports.

### B4. civicstrata (Thymeleaf sidebar, Bootstrap 5, TypeScript palette)

How it is built: `layout/sidebar.html` fragment `navList` is the menu and the only list; every item is gated by `sec:authorize` and Focused/Complete by `navMode`. A hidden `<template id="command-palette-source">` re-renders `navList` in Complete mode; `ts/command-palette.ts` reads link label and section from it and filters by substring of either, in menu order. `CommandPaletteSourceTest` proves palette links equal the Complete sidebar per role.

71 menu links in five zones (counts by section and role needed to open them):

| Zone / section | Links | Role | Labels |
|---|---|---|---|
| Discover | 5 | anonymous, any signed-in, USER | Find My Reps, Explore Districts, Help, My Todos, Create Account (anonymous only) |
| Browse | 7 | EXPLORER to ADMIN | Maps (EXPLORER); Parcels, Officials, Investors, Agent (USER); Voters (POWER_USER); Parcels by Use (ADMIN) |
| Investigate: Setup | 4 | POWER_USER | Q-Scores, Topic Dossiers, District Briefing, Notable Areas |
| Investigate: Registration, Elections, Turnout, Behavior, Compare | 3 + 3 + 2 + 5 + 1 | POWER_USER | Partisan Lean/Intensity/Trends; List, Results, Swing Analysis; Overview, Turnout Analysis; Voter Apathy, Ticket Splitting, Historical Trends, Performance, Precinct Triage; Compare |
| Operate: Moderation | 7 | POWER_USER | Approve Users, Voter Snapshots, Batch Jobs, Log Canvass Note, Canvass Rollup, Census Tables, Bucket Definitions |
| Operate: Import | 16 | ADMIN | Districts, Versioned Geo, Census Values, Voters, Parcels, Officials, Schools, Council Districts, Crime Stats, Food Access, Migration Data, Election Results, Presidential Results (MEDSL), Turnout, Precinct Demographics, Candidates |
| Operate: Export, Processing, Management, System | 5 + 3 + 7 + 3 | ADMIN | Voters, Voters (Geocoded), Investors, Parcel Stats, Parcels by Use; Geocoding, Voter-Parcel Match, Cache; Users, Areas, Geo Alignment, Jobs, Election Contests, Contest Results, Candidates; Database, Data Status, App Info |

Verdicts from the matching code: finds by label yes, by prefix yes (substring), by synonym no (no keyword field), by section name yes ("import" finds all 16 import pages, which is useful but accidental). Pages with a route and no menu entry (candidates, to be confirmed one by one in the implementation issue; the route list is heuristic and includes fragments): `/admin/investors`, `/admin/turnout-variance`, `/admin/data-import/jobs`, `/analysis/buckets`, `/analysis/fingerprint`, `/compare/setup`, `/compare/dashboard`, `/district/insights`, `/agent/byok`, `/admin/officials/offices`, `/admin/voters/snapshots/compare`, `/admin/precinct-turnout/comparisons`.

**Page actions (none in the palette).** Refresh materialized views (`/admin/voters/snapshots/refresh-views`, `/admin/investors/refresh-view`, `/admin/investors/refresh-stats`, `/admin/precinct-turnout/refresh`), backfill GEOIDs, many imports (voters, officials by Congress/OpenStates, FEC candidates, MEDSL), precinct-triage run, exports (voters, investors, parcels), stop/restart/abandon of import jobs. The import actions mostly duplicate menu pages already listed; refresh and backfill have no menu home.

## C. Open questions the templates could not settle

- **C1. How many corpusminder palette rows have empty keywords today?** Answer with a read-only query on the live database: `SELECT slug, route FROM nav_entries WHERE enabled AND (keywords IS NULL OR keywords = '')`. Needed to size the keyword backfill in the corpusminder issue.
- **C2. Does fand-app's stored `command_palette_entry` table still hold the rows listed in B1?** The migrations say which were inserted and deleted, not what a given install has. Check with `SELECT path, min_role FROM command_palette_entry`.
- **C3. Does Ctrl-K in SAMlytics and civicstrata behave as the code reads on a real browser** (focus return, mobile width, the Bootstrap offcanvas sidebar)? Not settled from templates; rewrite makes it moot but the replacement should keep the native `<dialog>`.
- **C4. Which of civicstrata's route-without-menu candidates are full pages and which are fragments or sub-pages?** The route list was gathered by pattern. The implementation issue starts by running civicstrata's route list against a coverage test like corpusminder's.
- **C5. Are fand-app's page routes without registry entries linked from other pages?** Some are (the nav audit marks several as sub-pages). The coverage test with a commented allowlist settles it.

## D. Filed issues


One implementation issue per app, each linking back to oconeco-ui#1 and carrying that app's open questions from section C:

- corpusminder: https://github.com/seanoc5/corpusminder-spring/issues/2079 (shared matcher, keyword backfill, page-action rows; C1)
- SAMlytics: https://github.com/seanoc5/SAMlytics/issues/656 (registry, admin links gated, `keymap.js`, coverage test; C3)
- civicstrata: https://github.com/seanoc5/civicstrata/issues/655 (registry, `paletteLabel`, coverage test; C3, C4)
- fand-app: https://github.com/seanoc5/fand-app/issues/2069 (residual after #1661/PR #1663: uncovered pages, stored rows, page actions, coverage test; C2, C5)
