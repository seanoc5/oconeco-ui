# fand-app UI/UX audit, 2026-12 (oconeco-ui#200)

Read-only audit of fand-app (commit `7a1318a`) against the OconEco UI rules. Rule ids are from `docs/rules-index.md` (e.g. UI-TBL-01). No fand-app code was changed; no issues were filed (the coordinator files the **Do** items after review).

## Bottom line

fand-app follows the *look* rules (colour tokens, no `dark:`, themes, tabular numbers) but has **not adopted the shared components**: only 10 of 172 page templates use `oconeco/table`, and `oconeco/panel` is referenced from 1 file, while 141 hand-built `card` blocks sit in 10 files. Most findings follow from that one gap. Most urgent: the global header chrome carries about 22 `title=` tooltips on every page, page titles are 24px (limit 20px), and about half the nav entries return 403 for a basic USER account.

### Top 10 findings (ranked)

| # | Sev | Finding | Rule | Pages |
|---|---|---|---|---|
| 1 | 🟡 | Hand-built cards instead of `oconeco/panel` (141 blocks, 10 files); panels do not collapse or resize | UI-PNL-01..03 | `/`, `/getting-started`, `/guide/john`, summary fragment |
| 2 | 🟡 | Only 10 of 132 table-bearing templates use `oconeco/table`; the rest have no settings menu, sort, filter or pager contract | UI-TBL-25, UI-TBL-03, UI-PGR-01 | `/glossary`, `/stages`, `/coverage`, `/heterodox`, `/documents` |
| 3 | 🟡 | `title=` tooltips: 154 lines in 44 templates; the layout alone puts about 22 on every page | UI-GEN-06 | every page |
| 4 | 🟡 | Page titles render at 24px on 22 of 24 sampled pages (rule: ≤20px working pages) and repeat the breadcrumb | UI-GEN-03, UI-FRM-03 | `/countries`, `/catalog`, `/stages` |
| 5 | 🟡 | About half the nav registry returns 403 for a USER account (50 of 108 entries) | UI-NAV-03 | nav registry |
| 6 | 🟡 | "Back to Dashboard" button plus a footer on working pages | UI-FRM-09, UI-FRM-03 | `/countries`, `/outputs` |
| 7 | 🟡 | Mobile: tables and wide blocks are clipped, not scrollable, at 390px (e.g. the status legend and role chip on Key Outputs) | UI-MOB-03, UI-MOB-05 | `/outputs`, `/countries`, `/documents` |
| 8 | 🟡 | Tap targets under 44px: 50-200 per page on `/country/USA`, `/heterodox`, `/stages` | UI-MOB-06 | those three |
| 9 | 🟡 | Hand-written pagers/page-size controls and "↗" cue cells | UI-PGR-04/05, UI-TBL-14 | `/countries`, guide reviews |
| 10 | 🟢 | CDN scripts (18), inline scripts (37 in 34 files), `confirm()` (14), `hx-confirm` (6 files), raw `keydown` (3), `localStorage` (14 lines in 4 files) | UI-GEN-08, UI-FRS-03, UI-KEY-01, UI-TBL-23 | various |

Not a finding but worth knowing: the geography map shows blank in the sandbox; the Leaflet script tag's integrity hash does not match the file unpkg serves today (see F-11), so the map may be blank for real users too.

## Method and limits

- App audited at `http://localhost:8082` (a local run), because the public site sits behind Cloudflare Access and the bot login cannot pass it. Data may differ from production.
- Logged in as the low-privilege `ux-bot` (role USER). 52 of 108 nav entries returned 200; 50 returned 403, 1 returned 400, 1 redirected. **The 50 pages that returned 403 were not audited visually**; their findings come from code only.
- 24 pages screenshotted at 1440 and 390 px wide, light and dark = 96 PNGs in `shots/` (7.0 MB). Shots wait 2.5 s after load so lazy panels fill. Dark shots set `data-theme="fand-dark"` on the page (fand-app ignores the OS colour scheme; nothing is saved).
- GET only; nothing that writes was clicked.
- Rules cited by id from `docs/rules-index.md`; counts are `grep` over `src/main/resources` at the audited commit.

## Page inventory

| Item | Count |
|---|---|
| Page templates (excluding fragments) | 172 |
| Fragment templates (`templates/fragments/`) | 41 files (60 incl. nested fragments) |
| Controllers | 120 files |
| Nav registry entries | 108 (63 palette-only) |
| Templates using `oconeco/table` | 10 |
| Templates containing `<table` | 132 (221 tables) |
| Page templates directly referencing any `oconeco/` fragment | 17 of 172 |
| Templates referencing `oconeco/panel` | 1 (`layout.html`) |
| Nav entries reachable as USER (HTTP 200) | 52 of 108 |

So about 10% of pages use shared fragments (17 of 172), and tables use them in under 8% of table-bearing templates.

## Grep counts

| Pattern (rule) | Count | Worst files |
|---|---|---|
| `title=` attributes (UI-GEN-06) | 154 lines / 44 files | layout chrome (about 22 per rendered page) |
| Hand-built `card` markup (UI-PNL-01) | 141 / 10 files | `getting-started/index` 36, `index` 20, `guide/john` 18, `fragments/summary` 16 |
| `<select` (UI-FRS state pill) | 164 / 84 files | (two-state selects not individually classified) |
| Page-size `<select name="size">` (UI-PGR-05) | 1 | |
| `p-6` / `py-4` (UI-GEN-03) | 39 / 66 | |
| `text-2xl`..`text-5xl` (type scale) | 222 / 153 files | |
| Literal hex colours (UI-COL-01) | 66 / 8 files | `layout`, `outputs/currentness`, `country/view`, `stages/diff`, `ledger/view` |
| inline `style=` | 59 | |
| `dark:` variants (UI-COL-03) | 0 | clean |
| Inline `<script>` without `src` (UI-GEN-08) | 37 / 34 files | |
| CDN `src`/`href` (UI-GEN-08) | 18 | cdn.jsdelivr.net 10, unpkg.com 5 |
| `confirm(` (UI-FRS-03) | 14 / 12 files | |
| `hx-confirm` (UI-FRS-03) | 6 files | `users/index`, `admin/system`, `admin/refresh`, `admin/settings`, `fragments/byok`, `candidates/overlays` |
| raw `keydown` listeners (UI-KEY-01) | 3 | `chat-rating.js`, `stage-diff.js`, `sidebar.js` (each may deserve the `keymap-exempt` mark; not checked) |
| `localStorage` (UI-TBL-23) | 14 lines / 4 files | `agent/chat`, `fragments/agent`, `chat-rating.js`, `theme.js`-adjacent |
| `↗` glyph (UI-TBL-14) | 5 files | `guide/reviews/*`, `guide/index` |
| Templates with "Showing" pager text (UI-PGR-04) | 24 | |

## Per-page scorecard (24 sampled pages)

Template column: whether the page template references `oconeco/` fragments. H1 is the measured rendered size at 1440. Rows: median row height (px) for the main table.

| Page | Uses lib fragment | H1 px | `title=` in DOM | Table row px | Shots |
|---|---|---|---|---|---|
| `/` | no | 20 | 22 | 33 | `root--*` |
| `/countries` | table | 24 | 23 | 29 | `countries--*` |
| `/explorer` | no | 24 | 23 | 49 | `explorer--*` |
| `/catalog` | table | 24 | 22 | 33 | `catalog--*` |
| `/coverage` | no | 24 | 352 | 59 | `coverage--*` |
| `/outputs` | no | 24 | 32 | 41 | `outputs--*` |
| `/outputs/world-wealth-table` | no | 24 | 72 | 45 | `outputs_world-wealth-table--*` |
| `/outputs/country-balance-sheet` | no | 24 | 22 | n/a | `outputs_country-balance-sheet--*` |
| `/country/USA` | no | 24 | 107 | 41 | `country_USA--*` |
| `/ledger/USA` | no | 24 | 22 | 53 | `ledger_USA--*` |
| `/constructs` | no | 24 | 22 | 57 | `constructs--*` |
| `/documents` | no | 24 | 24 | 38 | `documents--*` |
| `/glossary` | no | 24 | 22 | 112 | `glossary--*` |
| `/stages` | no | 24 | 50 | 196 | `stages--*` |
| `/stages/table` | no | 24 | 22 | n/a | `stages_table--*` |
| `/guide` | no | 24 | 22 | n/a | `guide--*` |
| `/groups` | table | 24 | 22 | n/a | `groups--*` |
| `/geography` | no | 24 | 22 | 45 | `geography--*` |
| `/what` | no | 24 | 21 | n/a | `what--*` |
| `/agent` | no | 18 | 19 | n/a | `agent--*` |
| `/getting-started` | no | 30 | 22 | n/a | `getting-started--*` |
| `/heterodox` | no | 24 | 258 | 38 | `heterodox--*` |
| `/authorities` | no | 24 | 68 | 61 | `authorities--*` |
| `/candidates` | no | 24 | 22 | 57 | `candidates--*` |

Shot names are `<slug>--<1440|390>-<light|dark>.png` under `shots/`.

## Findings

Severity: 🔴 broken, 🟡 friction, 🟢 polish. Each **Do** is an issue skeleton for a worker; each **Decide** needs a human call.

### F-01 🟡 Cards are hand-built, not `oconeco/panel`
- **User sees:** boxed sections that cannot collapse or resize, with inconsistent borders and header bands, on `/`, `/getting-started`, `/guide/john`.
- **Rule:** UI-PNL-01 (every card is a panel), UI-PNL-02 (collapses), UI-PNL-03 (resizes).
- **Evidence:** 141 hand-built card blocks in 10 files; `oconeco/panel` referenced only from the layout. Shots: `root--1440-light.png`, `getting-started--1440-light.png`.
- **Do:**
  - **Goal:** Replace hand-built `card`/`card-body` markup with `oconeco/panel :: panel` in the 10 files, biggest first.
  - **Constraints:** no visual regressions at 390px; keep existing ids used by HTMX targets; no new lib components.
  - **Acceptance criteria:** the card regex finds 0 hits in changed files; each panel collapses; fand-app lint ratchet lowered.
  - **Pointers:** `getting-started/index.html` (36), `index.html` (20), `guide/john.html` (18), `fragments/summary.html` (16).

### F-02 🟡 Most tables are hand-written
- **User sees:** tables with no Table settings menu, inconsistent sort/filter/pager behaviour, row heights from 29 px up to 196 px (`/stages`) and 112 px (`/glossary`).
- **Rule:** UI-TBL-25 (every table is full), UI-TBL-03 (sortable headers), UI-TBL-27 (one-line rows), UI-PGR-01 (Pageable params).
- **Evidence:** 10 `oconeco/table` users vs 132 templates with `<table`; median row heights in the scorecard. Shots: `stages--1440-light.png`, `glossary--1440-light.png`.
- **Decide:** migrate all, or only the browse pages?
  - A: all 132 (consistent; large, many are admin tables).
  - B: the 10 busiest read pages first, then opt out the rest with a one-line reason (UI-TBL-25 allows it).
  - C: leave as is (cheap; keeps the gap).
  - **Recommend B**: the rule already allows reasoned opt-outs, and the busiest pages give most of the value.

### F-03 🟡 `title=` tooltips in the chrome and on pages
- **User sees:** native browser tooltips (slow, unstyled, not keyboard reachable) on header and sidebar controls on every page.
- **Rule:** UI-GEN-06.
- **Evidence:** DOM count of `title=` is 22 on a page with no content tooltips (`/`, `/ledger/USA`), 352 on `/coverage`, 258 on `/heterodox`; 154 lines in 44 templates in source.
- **Do:**
  - **Goal:** Replace `title=` with `oconeco/hover-card` (keep `aria-label`) starting with `layout.html`, then `coverage`, `heterodox`, `country/view`.
  - **Constraints:** `<abbr>` and the `<title>` element stay.
  - **Acceptance criteria:** DOM `title=` count on `/` is 0; `/coverage` under 10.
  - **Pointers:** `layout.html`, `coverage/index.html`, `heterodox/index.html`.

### F-04 🟡 Page title is 24px and repeats the breadcrumb
- **User sees:** a large in-page heading plus the breadcrumb saying the same thing; titles are bigger than the rest of the working page.
- **Rule:** UI-GEN-03, UI-FRM-03.
- **Evidence:** measured h1 is 24px on 22 of 24 pages (30px on `/getting-started`); 20px on `/`. Shot: `countries--1440-dark.png` (title "Country Balance Sheets").
- **Do:**
  - **Goal:** Drop the in-page h1 (or shrink to the lib's size) on working pages, relying on the breadcrumb.
  - **Constraints:** keep an accessible heading (visually reduced), do not touch hero/landing pages without a Decide.
  - **Acceptance criteria:** measured h1 ≤ 20px on the 24 sampled pages.
  - **Pointers:** shared page-header fragment or `layout.html`.

### F-05 🟡 Nav shows entries the user cannot open
- **User sees:** (to confirm) menu or palette items that lead to a 403 page.
- **Rule:** UI-NAV-03 (a link is never shown to a role whose URL returns 403).
- **Evidence:** for the USER bot, 50 of 108 registry paths return 403. Not verified: whether the sidebar or palette actually *lists* them to that role (the sidebar shot shows a short list; `paletteOnly` entries were not exercised).
- **Do:**
  - **Goal:** Verify per role that `visibleEntries(viewer)` hides every entry whose URL returns 403; add a test that walks the registry per role.
  - **Constraints:** read-only walk; no new role model.
  - **Acceptance criteria:** the test fails if any visible entry returns 403 for its role.
  - **Pointers:** `NavRegistry.kt`.

### F-06 🟡 "Back to Dashboard" button and footer on working pages
- **User sees:** a prominent "Back to Dashboard" button at the top right of data pages, and a footer under them.
- **Rule:** UI-FRM-09 (no footer on working pages), UI-FRM-03 (breadcrumb replaces in-page chrome).
- **Evidence:** footer present on all 24 pages (`layout.html` line ~633); the button appears on `/countries`, `/outputs`. Shot: `countries--1440-dark.png`.
- **Do:** remove the footer on working pages (keep a quiet version number in the menu) and the Back button where the breadcrumb already links to the dashboard.

### F-07 🟡 Phone layout clips instead of scrolling
- **User sees:** at 390px the Key Outputs legend runs off the edge ("POWER_USE" cut off); tables and wide blocks are cut off.
- **Rule:** UI-MOB-03, UI-MOB-05.
- **Evidence:** the page itself does not scroll sideways (page overflow 0 on all 24 pages), but 50 to 1,600 elements per page extend beyond the viewport on `/country/USA` (1634), `/documents` (1448), `/stages` (579), `/ledger/USA` (507), `/heterodox` (503), `/countries` (502), `/coverage` (494). Shot: `outputs--390-dark.png`.
- **Do:**
  - **Goal:** Wrap wide tables and legends in `overflow-x-auto` with a sticky first column on the listed pages.
  - **Constraints:** desktop layout unchanged.
  - **Acceptance criteria:** each listed page's content is reachable by scrolling inside its own container at 390px.
  - **Pointers:** `outputs/index.html`, `documents/index.html`, `country/view.html`.

### F-08 🟡 Small tap targets
- **User sees:** hard-to-hit links and buttons on a phone.
- **Rule:** UI-MOB-06.
- **Evidence:** targets under 44px at 390px: 208 on `/country/USA`, 141 on `/heterodox`, 84 on `/stages`.
- **Do:** apply the lib's coarse-pointer padding rule to those pages' links and buttons.

### F-09 🟡 Hand-written pager, page-size select and `↗` cue
- **User sees:** a hand-written Previous/Next pager ("Showing 1 - 20 of 237"), a page-size `<select>` on one page, and `↗` arrows on guide review pages.
- **Rule:** UI-PGR-04, UI-PGR-05, UI-TBL-14.
- **Evidence:** 1 page-size select; 5 files with `↗`. Shot: `countries--1440-dark.png`. Not verified: whether the pager is repeated at the bottom of `/countries`.
- **Do:** switch to the lib's pager and Table settings menu on those pages; replace `↗` with the chevron.

### F-10 🟢 Scripts and prefs in the wrong place
- **User sees:** nothing directly; slow loads, blocked pages if a CDN fails, preferences that do not follow the user between browsers.
- **Rule:** UI-GEN-08, UI-FRS-03, UI-KEY-01, UI-TBL-23.
- **Evidence:** 18 CDN references, 37 inline scripts, 14 `confirm(` and 6 files with `hx-confirm`, 3 raw `keydown` listeners, 14 `localStorage` lines in 4 files (counts table).
- **Do:** one cleanup issue per class, smallest first (`hx-confirm` to undo or the shared dialog; chat prefs to `user_view_prefs`).

### F-11 🟡 Geography map is blank (cause partly established)
- **User sees:** an empty map area on `/geography`. Shot: `geography--1440-light.png`.
- **Rule:** no rule: gap (third-party scripts are covered by UI-GEN-08; nothing says what happens when one fails).
- **Evidence:** the Leaflet script tag in `geography/index.html` (line 320) has `integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV/XN/WLs="`; the file unpkg serves today hashes to `sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=`. The two hashes differ in their last 12 characters, so the browser refuses to run the script; the pinned hash looks mistyped. Not verified: that this is the only reason the map is blank.
- **Do:** fix the hash (or vendor Leaflet under `static/`, which also clears the CDN rule); add a visible message when the map script fails.

### F-12 🟡 Content is not rendered as markup on the glossary
- **User sees:** glossary definitions as plain text rows, 112 px tall.
- **Rule:** UI-TBL-27 (one-line rows).
- **Evidence:** `glossary/index.html` line 92 renders `th:text="${t.definition}"`; median row 112 px. Shot: `glossary--1440-light.png`.
- **Do:** truncate the definition to one line with the full text in the row's hover card or expand view.

### F-13 🟢 Scenario compare returns 400 without a parameter
- **User sees:** a bare error page when opening Scenario Comparison from the palette.
- **Rule:** no rule: gap (what a palette-only entry that needs a required parameter should do).
- **Evidence:** `OutputsController` `/scenario-compare` requires `compareId`; the nav entry links to the bare path, which returned 400.
- **Decide:** A: give the entry a default (pick the first alternative scenario); B: show a chooser page when `compareId` is missing; C: remove the palette entry. **Recommend B**, cheapest for users.

### F-14 🟢 Country page makes many calls a USER cannot use
- **User sees:** nothing visible; the page is slower and noisy in logs.
- **Rule:** no rule: gap.
- **Evidence:** loading `/country/USA` as the USER bot produced 81 HTTP 403 responses out of 115 requests (the other tested pages: 0).
- **Do:** skip the lazy panels (comments and similar) the viewer's role cannot read, rather than requesting and failing. Cause of each 403 not identified individually.

## Follow-ups to the audit itself

- Re-run the 50 pages that returned 403 as an ADMIN-role bot (needs an operator-provided account).
- Add a `--settle` option to `tests/screens/ux-shots.js` (it snapshots at network-idle, before lazy panels fill, so phone shots show loading skeletons).
- Verify F-05 and F-09 open points listed above.

## Tools in this directory

- `tools/shoot.js`: re-shoot helper (settle wait, dark theme via page attribute).
- `tools/dom-audit.js`: read-only DOM measurements (h1 size, overflow, row heights, `title=`, small targets).
