# SAMlytics UI/UX audit, 2026-12 (oconeco-ui#201)

Audited 2026-12-09/10 against `docs/rules-index.md` (218 rules). Read-only: GET pages only, logged in as the `ux-bot` Keycloak user (role USER). App code: `seanoc5/SAMlytics` at depth 1 (its UI-lib submodule is pinned at `c55f470`, **15 commits behind** oconeco-ui main `f2041fc`; some findings below may already be fixed in the lib and only need a bump).

## Bottom line

SAMlytics has the right chrome (dark sidebar, omnibar, dense tables on `oconeco/table`, `oconeco/field` forms) but has **not adopted the lib panel, button or hover-card fragments**: 120 hand-built `ui-panel` blocks, 206 `ui-btn` buttons and 0 `oconeco/panel` / `oconeco/button` / `oconeco/hover-card` uses. That one gap causes most of the rule misses (no collapse, resize or help card on any panel; filled red Delete buttons; 65 `title=` tooltips). Beyond that, 4 things are visibly broken today: overlapping breadcrumbs, an unreadable "Active" pill in dark mode, a 12 MB `/solr` page, and a Name column squeezed to ~30 px on `/classification/rules`.

Coverage: 26 pages screenshotted at 1440 and 390, light and dark (104 PNGs, 5.5 MB). 53 full pages inventoried from 131 GET routes. Admin pages (10) 403 for `ux-bot`, so they were audited from code only.

### Top 10 findings (ranked)

| # | Sev | Finding | Page(s) | Rules |
|---|---|---|---|---|
| 1 | 🔴 | Breadcrumb crumbs overprint each other when the current crumb is long | `/opportunities/{id}`, `/opportunities/summary`, `/watchlists/atc`, `/opportunities/import` | UI-FRM-03 |
| 2 | 🔴 | "Active" status pill is unreadable in dark mode; count badge is low contrast | `/opportunities` (dark) | UI-COL-07 |
| 3 | 🔴 | `/solr` returns a 12 MB page (pager emits one link slot per page of ~200k pages, ~800k blank lines); a headless screenshot times out | `/solr` | gap (page weight), UI-PGR-04 |
| 4 | 🔴 | Primary Name column ~30 px wide ("b", "r."), table clipped at right | `/classification/rules` | UI-TBL-26, -27 |
| 5 | 🟡 | Panels, buttons and tooltips are hand-built, not lib fragments | 46 of 53 pages | UI-PNL-01/02/03/09, UI-DET-07, UI-GEN-06 |
| 6 | 🟡 | Opportunities list rows wrap to 55 px (about 7 rows on screen), no active-filter count although 217k of 253k rows are hidden by default | `/opportunities` | UI-GEN-02, UI-TBL-07/27, UI-FLT-01 |
| 7 | 🟡 | Error pages: 404/400 return raw JSON; 403 has no chrome, a debug block, and a button to a page the user cannot open; nav shows Job Dashboard (403) to a USER | unknown URL, `/search/postgres`, `/admin*` | UI-DET-13, UI-NAV-03 |
| 8 | 🟡 | Filled red Delete buttons beside the title, oversized detail title | `/opportunities/{id}`, `/naics-codes/11` | UI-DET-06, UI-DET-03 |
| 9 | 🟡 | Hero titles and stat slabs: in-page h1 duplicates the breadcrumb; 16 stat slabs, 4 stacked about 1000 px tall on a phone | `/favorites`, `/`, `/classification/rules`, `/contentChunks` | UI-GEN-03, UI-FRM-03, UI-DET-02 |
| 10 | 🟡 | Pager and filters: "Page 1 of N" only, always-open filter panels, a page-size select, full-size pager chrome on 5-row tables | `/naics-codes`, `/contentChunks`, watchlists, `/opportunities/summary` | UI-PGR-04/05, UI-FLT-01 |

## Page inventory

131 GET routes (259 total mappings: 113 POST, 11 DELETE, 3 PUT, 1 PATCH). Per `page-inventory.tsv` (follows `th:replace` references up to 3 levels):

| Kind | Count |
|---|---|
| Full pages | 53 |
| Fragments (htmx partials) | 48 |
| REST / JSON (`/api/*`) | 20 |
| Redirects | 10 |

Of the 53 full pages: 21 use `oconeco/table`, 23 use `oconeco/field`, 42 use at least one shared lib fragment (table or field), 46 contain hand-built `ui-panel`, 6 contain a raw `<table>`. 0 use `oconeco/panel`. Routes that depend on a model-computed view name were resolved by reading the controller.

## Grep counts (templates + static JS; per-file in `grep-counts.tsv`, script `grep-counts.sh`)

| Metric | Total | Notes |
|---|---|---|
| Hand-built `ui-panel` | 120 | top: watchlists/workspace 8, index 7, admin/batch-jobs 7, profile 6, opportunities/view 6 |
| `ui-btn` vs `oconeco/button` | 206 vs 0 | |
| `ui-stat` slabs | 16 | home 4, classification rules 4 |
| `title=` / `th:title=` | 65 in 21 files | UI-GEN-06; app's own `hovercard.js` used in 9 places |
| `hx-confirm` | 8 (+1 JS comment) | UI-FRS-03 |
| Raw `<table` outside `templates/ui` | 7 | search all-results (2), solr results, corpusminder-exports detail, import-runs-table, opportunities/view, import-run-errors |
| `<select>` | 19 in 9 files | 1 truly two-state (admin settings On/Off); watchlist page-size select |
| GET forms | 7 | |
| Raw `keydown` listeners | 1 | exempt via `ui-lint-allow` (dismiss only) |
| `localStorage` | 2 files | menu group state, help-strip dismissal (per-viewer conveniences, OK) |
| `↗` arrows | 3 | rate.html:57, watchlists/workspace.html:183, :303 |
| Emoji icons | 2 | rate.html:68-69 (👍/👎) |

The app's own ratchet lint (`scripts/ci/ui-lint.sh`) agrees: hx_confirm 8, raw_table 7, hand_rolled_alert 1, all others 0.

## Measurements (`measurements.tsv`, 28 pages x 2 widths)

- First table row height: `/opportunities` 55 px, `/opportunities/import` 65 px, rules 50, watchlists 50, NAICS 38, summary and content chunks 32. UI-GEN-02 wants 25+ rows per screen.
- Horizontal page scroll at 390 px: only `/profile/tokens` (page 564 px wide in a 390 px viewport). Everything else fits.
- Every page title is unique (the old "SAMlytics Dashboard on every tab" issue is fixed), except `/` which is still "SAMlytics Dashboard".
- Inputs under 16 px font at 1440: 15 on `/opportunities`, 55 on `/opportunities/create` (fine on desktop; 0 on the 390 run, so no iOS zoom issue).
- The automated breadcrumb-overlap probe did not trigger, so finding 1 rests on the screenshots, not the probe.

## Findings in detail

Screenshot names are in `shots/` as `<slug>--<width>-<scheme>.png`.

### 1. 🔴 Breadcrumb crumbs overprint each other
- **Sees:** in the header, the parent crumb ("Opportunities", "Watchlists") is drawn under the current crumb ("Opportur70ZL192...", "ATC Wat..."), so both are unreadable.
- **Rule:** UI-FRM-03 (the breadcrumb is the page title). **Where:** `/opportunities/278e1ebb…`, `/opportunities/summary`, `/watchlists/atc`, `/opportunities/import`. **Shot:** `opportunities_278e1ebb768b44949b2b489af2923e20--1440-light.png`.
- **Likely cause (not browser-verified):** `.app-breadcrumb-list` is `nowrap; overflow:hidden` and the items are `min-width:0` but earlier crumbs do not keep their width, so a long last crumb sits on top of them (`static/css/tailwind-input.css` ~L803-813, `layouts/fragments/breadcrumb.html`).
- **Do:** Goal: breadcrumbs never overlap. Constraints: keep one line; truncate only the current crumb with an ellipsis; earlier crumbs `flex-shrink:0`. Acceptance: no overlap at 1440 and 390 on the four pages; hover card shows the full text. Pointers: the two files above.

### 2. 🔴 Dark mode: "Active" pill unreadable
- **Sees:** a pale green pill with no visible text; the "36,429 matching opportunities" badge is faint. **Rule:** UI-COL-07 (4.5:1). **Where:** `/opportunities` dark. **Shot:** `opportunities--1440-dark.png`.
- **Do:** Goal: status pills and count badges pass 4.5:1 in dark. Constraints: use the lib's `--state-*` tokens, not new colours. Acceptance: contrast checked for each pill variant in both schemes. Pointers: `ui-badge` rules in `tailwind-input.css`.

### 3. 🔴 `/solr` is a 12 MB page
- **Sees:** a long wait; headless Chrome timed out on the screenshot (30 s). The server answers in ~4 s. **Rule:** no rule: gap (page weight budget). Related UI-PGR-04.
- **Cause:** `solr/fragments/results.html:62` loops `numbers.sequence(0, totalPages - 1)` and only renders links within +/-2 of the current page, leaving one blank line per skipped page (802,695 blank lines of 803,603).
- **Do:** Goal: `/solr` under 300 KB. Constraints: no behaviour change. Acceptance: the loop runs from `max(0,current-2)` to `min(total-1,current+2)`; page size measured before and after. Pointers: that file line 62. Also add "Page weight" as a Decide for the rules (see D2).

### 4. 🔴 `/classification/rules`: Name column crushed
- **Sees:** names render as "b", "r.", "d" at ~30 px wide while other columns have spare room; "UPDATED" is clipped at the right edge at 1440; four stat slabs on top (about 1000 px on a phone). **Rule:** UI-TBL-26, UI-TBL-27, UI-DET-02. **Shot:** `classification_rules--1440-light.png`, `--390-light.png`.
- **Do:** Goal: the name column gets the free width and the table fits at 1440. Constraints: no horizontal clip on desktop. Acceptance: the first column is at least 20 chars wide; slabs removed or folded into the panel header count. Pointers: `classification/rules-list.html`.

### 5. 🟡 Hand-built panels, buttons, tooltips (systemic)
- **Sees:** card headers with no collapse chevron, resize handle or help card; icon buttons with native `title=` tooltips (65).
- **Rules:** UI-PNL-01/02/03/09, UI-DET-07, UI-GEN-06. **Where:** 46 of 53 pages.
- **Decide (D1):** A. Adopt `oconeco/panel`, `oconeco/button`, `oconeco/hover-card` wholesale, page by page (recommended: the lib now has collapse, resize, help cards and the 15 newer commits; keeps the rules enforceable by the shared lint). B. Keep the local `ui-*` kit and port its behaviour into the lib. C. Declare `ui-*` the SAMlytics standard and add it to the rules. Default if silent: A, starting with the bump of the lib submodule.
- Note the oconeco-web-ui skill (UI-TPL-02) still says SAMlytics is on Bootstrap 5; it has been on Tailwind 4 since SAMlytics#638 (docs gap, **Do:** update that line).

### 6. 🟡 Opportunities list
- **Sees:** rows wrap to 2-3 lines (55-75 px), dates break ("2026-12-" / "09"), title links always underlined, boxed expand glyph, pager only Previous/Next with "Page 1 of 1822", the Filters toggle shows no count though the default hides 217k of 253,721 records, "Keyword" / "Profile" labels misaligned.
- **Rules:** UI-GEN-02, UI-TBL-07/27, UI-DET-11, UI-PGR-04, UI-FLT-01. **Shot:** `opportunities--1440-light.png`, `--390-light.png`.
- **Do:** Goal: one-line rows, a visible active-filter count. Acceptance: 20+ rows per 900 px screen at 1440; Filters (n) badge; compact date cell. Pointers: `opportunities/list.html`, lib `oconeco/table` compact date and glyph cells (lib#177, #182).

### 7. 🟡 Error pages and nav
- **Sees:** an unknown URL and `/search/postgres` with no `q` return raw Spring JSON though `error/404.html` exists; the 403 page has no sidebar or header, shows a Path/Timestamp block and an "Admin Dashboard" button; the sidebar offers Job Dashboard (`/admin/batch/`) to a USER, which 403s; nav links with a trailing slash (`/opportunities/`, `/naics-codes/`, `/contentChunks/`, `/admin/batch/`) take a 308 redirect.
- **Rules:** UI-DET-13, UI-NAV-03, UI-TPL-06.
- **Do:** Goal: every error is a themed page inside the chrome. Acceptance: browser-accepting requests get HTML for 400/403/404; no debug block; nav hides links the role cannot open; nav hrefs have no trailing slash. Pointers: `error/*.html`, `nav/NavRegistry.kt`.

### 8. 🟡 Detail pages
- **Sees:** a filled red Delete top right; oversized title; sections are headings in one big box, not banded panels; the label column is not tinted (`/opportunities/{id}`); `/naics-codes/11` also wastes 20% on a description label column and shows oversized "Code" / "Level" pills.
- **Rules:** UI-DET-03, UI-DET-06, UI-PNL-10. **Shots:** `opportunities_278e1ebb…--1440-light.png`, `naics-codes_11--1440-light.png`.
- **Do:** Goal: delete is a quiet end-of-page action with undo; 16 px title; fact grid in a banded panel. Pointers: `opportunities/view.html`, `naics-codes/view.html`.

### 9. 🟡 Hero titles and stat slabs
- `/favorites` shows a ~32 px "My Favorites" hero while the breadcrumb repeats it; `/reminders` has a large h1 and subtitle; `/contentChunks` and `/classification/rules` have an in-page h1 and no crumb; 44 templates declare `<h1>` or `ui-page-title`. 16 `ui-stat` slabs (home 4).
- **Rules:** UI-GEN-03, UI-COL-09, UI-FRM-03, UI-DET-02.
- **Decide (D2):** are dashboard stat slabs allowed on the home page? A. No: use a compact count strip (recommended: consistent with UI-DET-02). B. Yes, home only: add a rule. Default if silent: A. The h1 removal is a straight **Do** on the pages listed.

### 10. 🟡 Pager and filter chrome
- `/naics-codes`, `/contentChunks` (page 1 of 90,077, no total) lack "Showing X-Y of Z"; "Search & Filter" is always open with no Filters (n) toggle; watchlist table tools carry a page-size select; `/opportunities/summary` shows "Showing 1-5 of 5 / Page 1 of 1" on tiny tables and leaves a ~100 px blank gap under the controls.
- **Rules:** UI-PGR-04/05, UI-FLT-01. **Do:** adopt the lib pager and the collapsed filters fragment; remove the size select.

### Smaller findings (all grouped)
- 🟡 Crushed columns on `/interest-profiles` (name cut at ~90 px, Enabled is plain text not a pill: UI-FRS-12) and `/watchlists/atc` (Opportunity column cut to ~7 chars: UI-TBL-26/27).
- 🟡 `/lenses` shows "CorpusMinder unavailable." twice with no Retry (UI-DET-13); seen once on 2026-12-09, may be transient.
- 🟡 `/opportunities/import`: CSV requirements list in an oversized single column, history table clipped on the right, native file control unstyled.
- 🟡 `/` : Solr Index panel empty (count 4012807 but no body), type badges clipped (UI-TBL-33), counts unformatted in panel headers while slabs use commas.
- 🟡 Watchlist workspace: help banner plus a 3-line key hint push the table down; "Open the full detail page ↗" links (UI-TBL-14); keyword / concept / semantic are raw radios (UI-TBL-05).
- 🟡 8 `hx-confirm` dialogs (UI-FRS-03): 3 on admin job triggers, notes and reminders delete in `opportunities/view.html:312,407` should use undo.
- 🟡 7 raw `<table>`s (UI-TBL-45, UI-TPL-12).
- 🟡 Mobile: the omnibar box overlaps the "SAMlytics" wordmark in the header on every page at 390 px; `/profile/tokens` scrolls the whole page sideways (564 px).
- 🟡 `/naics-codes`: Sector column repeats the same text; 3 bordered action buttons per row including a red trash.
- 🟢 Two-state On/Off select in admin settings (UI-FRS-12); switch widgets on rules Enabled (UI-FRS-13).
- 🟢 👍/👎 emoji icons (rate.html:68-69). They show as empty boxes in the server Chrome used here, probably a missing emoji font in the screenshot machine, not necessarily an app bug; still not the shared glyph set.
- 🟢 `/opportunities/search`: "Chunks: Searches NLP-processed sentences" copy looks stale; "Search Tips" / "Processing Priority" panels should be help cards (UI-PNL-09).
- 🟢 `/profile` is the cleanest page: banded panels, one title, short copy. Good reference.

## Limitations

- Admin pages (`/admin*`, `/poweruser/attachment-batch`) return 403 to `ux-bot`; audited from templates only (counts above include them).
- Screenshots are viewport-only (no full-page), Chrome only, and `/solr` could not be screenshotted (30 s timeout); the 12 MB size and its cause were measured with curl and the template.
- Not checked: whether Delete / New buttons are hidden server-side for USER (UI shows them on content chunks).
- Pages were seen with whatever data the live app had on 2026-12-09.
