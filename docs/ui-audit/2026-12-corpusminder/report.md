# corpusminder UI/UX audit, 2026-12 (oconeco-ui#199)

Read-only audit of the live app (http://kdeyoga:8081) against `skill/SKILL.md` and `docs/oconeco-ui-policy.md`. `docs/rules-index.md` does not exist, so rules are cited by section name. Nothing was changed in any app; no issue was filed (the coordinator files the Do items after review).

## Bottom line

corpusminder's own pages look good on a desktop in light mode, and the newer pages (forum detail, content detail, mail) are close to policy. Three things are actually broken, all on phones or in dark mode:

- **On a phone, 7 list pages show the first column as 0-3 letters** (CM-01), so you cannot tell rows apart. Two pages also scroll sideways (CM-03).
- **In dark mode, text boxes and dropdowns are black text on a see-through background** (contrast 1.00:1, CM-02), so typed text and chosen values are unreadable.
- **Most of the rest is drift from the shared library**: 662 hand-built cards in 239 files, 64 submit-to-filter forms, 46 `hx-confirm` uses in 31 files, 339 `title=` attributes in 107 files.

Coverage: 287 distinct full-page routes found (129 admin); 28 pages screenshotted at 1440 and 390, light and dark (112 shots, 10.7 MB); all 28 scored in the scorecard below. Admin pages were audited from code only (see Method and limits).

## Top 10 findings (ranked)

Severity: 🔴 broken, 🟡 friction, 🟢 polish. Each is detailed below.

| Rank | Id | Sev | What a user sees | Pages |
|---|---|---|---|---|
| 1 | CM-01 | 🔴 | Phone: first column of list tables is 0-3 letters wide | /forums, /questions, /corpora, /content, /contexts, /guidelines, /statements |
| 2 | CM-02 | 🔴 | Dark mode: inputs and selects are unreadable | every page with a form (measured on /questions) |
| 3 | CM-03 | 🔴 | Phone: page scrolls sideways (+135 px, +392 px) | /concepts/46643, /fetchers |
| 4 | CM-05 | 🟡 | Filter forms with a Filter button plus per-page and other selects, instead of live filters and the Table settings menu | /questions, /content, /items, /contexts, /collections, /statements, /guidelines, /search/list |
| 5 | CM-08 | 🟡 | Hand-built white card slabs and 24 px headings instead of panels (662 cards in 239 files) | /concepts/46643, /contexts/7, /profile/settings, /questions/new, /reading-lists, /dashboard |
| 6 | CM-06 | 🟡 | Indigo primary buttons that do not match the gold button used elsewhere | /questions, /contexts, /statements, /concepts/46643, /dashboard |
| 7 | CM-20 | 🟡 | Browser confirm-style prompts wired through `hx-confirm` (46 uses, 31 files) | admin and detail pages |
| 8 | CM-07 | 🟡 | List rows wrap to two lines instead of one | /questions, /content, /statements, /contexts |
| 9 | CM-14 | 🟡 | `localStorage` used 53 times in 14 files, some for view preferences | JS and layout |
| 10 | CM-09 | 🟢 | Hover tooltips from `title=` (339 in 107 template files, 50 more in Kotlin-built HTML) | most pages; 120 on /forums/2 alone |

## Page inventory

Method: routes read from the controllers (GET mappings), mapped to the Thymeleaf template they return, then each template scanned for `oconeco/*` fragment use. Files: `routes-raw.tsv` (692 GET mappings, 176 under /admin), `inventory.tsv` (271 page templates, one row each), helper scripts `routes.pl` and `inventory.pl` (reference only: they were run from a scratch directory and the committed `inventory.tsv` is a trimmed 11-column copy of their output, so they do not reproduce it byte for byte). Route extraction is regex-based and approximate.

| Measure | Count |
|---|---|
| GET mappings found | 692 |
| Distinct full-page routes (return a `pages/` template) | 287 (129 under /admin) |
| Page templates | 271 |
| Routes whose template uses any shared lib piece | 105 (48 admin) |
| Routes using the shared table (`oconeco/table`) | 86 |
| Routes using the shared panel (`oconeco/panel`) | 21 |
| Routes with a hand-written `<table>` and no shared table | 83 |

Reading it: only about 1 route in 3 touches the shared library at all; the panel is the least adopted piece (21 routes), which is why hand-built cards dominate (CM-08).

## Grep counts

Per-file numbers are in `grep-counts.tsv` (script `grep-counts.pl`, run over a depth-1 clone of corpusminder-spring: templates plus `static/js`, excluding vendor and `oconeco/` copies). Heuristics, so numbers are "at least about":

- **Hand-built card**: a `class` with `rounded`, a border or shadow, `bg-surface` or `bg-white`, and `p-4` to `p-6`.
- **`↗`**: the glyph, `&#8599;`, `&#x2197;` or `&nearr;`.
- **Two-state select**: a static `<select>` with exactly two non-empty options (no `th:each`).
- **`title=`**: attribute on any tag except `<title>`, quote-aware.
- **Raw keydown**: `addEventListener('keydown'`. Of the 10, all carry a `keymap-exempt:` comment (input-local keys only), so they are policy-compliant.
- **Filter-submit form**: a GET form with a button or input labelled Filter, Apply, Search, Go or Update.

| Check | Total | Files | Top offenders (count) |
|---|---|---|---|
| Hand-built cards | 662 | 239 | pages/concept-detail 19; admin/concept-import 15; admin/system-config 15; search-workbench 13 |
| `↗` in templates | 6 | 6 | one each (admin/concept-compare, admin/dashboard-detail, evaluation/rubric, rubric-calibration, ...); plus 8 lines in 6 Kotlin files (ContentController builds the `/content` source cell) |
| Two-state `<select>` | 29 | 21 | pages/concept-suggest 3; fragments/research-start 2; admin/boilerplate-fragments 2; admin/search-index 2 |
| `title=` | 339 | 107 | fragments/concept-builder 27; fragments/concept-vocab-panel 12; fragments/search-results-split 10; fragments/concept-detail-card 9; Kotlin-built HTML adds 50 lines in 20 files (CorpusController 9, ForumController 8) |
| Raw keydown | 10 | 9 | pages/discover 2; concept-tree-wunderbaum.js, corpus-terms-keyboard.js, sayt-combobox.js 1 each; all marked `keymap-exempt` |
| `localStorage` | 53 | 14 | panel-collapse.js 9, layouts/main.html 9, concept-vocab-panels.js 8, concept-tree-wunderbaum.js 5 |
| `hx-confirm` | 46 | 31 | fragments/corpus-management 5; admin/concept-import 4; admin/corpus-vocabulary-view 3; admin/user-detail 3 |
| `<table>` tags | 162 | 116 | fragments/research-start 4; admin/batch-execution-detail 4; admin/concept-history 4; admin/concept-lexicon-report 4 (plus 1 in Kotlin) |
| Filter-submit forms | 64 | 63 | admin/corpus-lens-hits 2; every other file 1 |

## Page scorecard (28 shot pages)

Shots are `shots/<page>--<1440|390>-<light|dark>.png` (page `/` is `root`, `/concepts/46643` is `concepts_46643`, and so on). "Shared lib pieces" comes from `inventory.tsv`. Cells carry ✅ clean, 🟡 friction, 🔴 broken.

| Page | Template | Shared lib pieces used | Desktop 1440 | Phone 390 | Findings |
|---|---|---|---|---|---|
| `/` home (search landing) | `home` | none | ✅ clean, one input, recents | 🟡 omnibar placeholder clipped ("search for an") | CM-19 |
| `/dashboard` dashboard | `dashboard` | raw table x1 | 🟡 gold "New Search" tile is the loudest thing on a page whose job it duplicates; crumb clipped | ✅ no sideways scroll | CM-08, CM-12, CM-19 |
| `/discover` web search | `discover` | none | 🟡 big empty state plus a Recent Searches table that duplicates the dashboard; crumb clipped ("W. Pick wher…") | ✅ | CM-12, CM-19 |
| `/forums` forum tree table | `forums` | table, panel | ✅ dense tree table; 🟡 no item count under it | 🔴 forum names invisible (name column is 0 px wide) | CM-01, CM-13 |
| `/forums/{id}` forum detail | `forum-detail` | table, panel, field, button, entity-icons, empty, hover-card, composer, split, raw table x6 | ✅ panels, bands; 🟡 explanation lines above panels, near-empty "Ask this forum" panel, 120 `title=` in DOM | 🟡 not inspected closely (metrics clean) | CM-09, CM-19 |
| `/questions` questions list | `questions` | table | 🟡 two-line rows, indigo primary button, submit "Filter" button | 🔴 titles cut to 2-3 letters | CM-01, CM-05, CM-06, CM-07 |
| `/questions/{id}` question detail | `question-detail` | panel, view-mode, composer | ✅ panels; 🟢 raw URLs break mid-word | ✅ | CM-21 |
| `/corpora` corpora list | `corpora` | table, view-prefs-toolbar, column-chooser, raw table x1 | 🔴 label cut to 3 letters, Actions column clipped, 13 columns | 🔴 label cut to 3 letters | CM-01, CM-04, CM-05 |
| `/corpora/{id}` corpus detail | `corpus-detail` | table, panel, button, empty, raw table x2 | ✅ panels; 🟡 per-page select inside panel header; loose "Sources" form below the panels | 🟡 6 inputs under 16 px | CM-05, CM-08, CM-15 |
| `/concepts` concept workspace | `concepts` | raw table x3 | 🟡 two empty panes take 2/3 of the width; 10 px controls | not inspected (metrics clean) | CM-19 |
| `/concepts/{id}` concept detail | `concept-detail` | raw table x1 | 🟡 half panels, half white slabs; 24 px h1; indigo buttons | 🔴 header actions push page 135 px sideways | CM-03, CM-06, CM-08 |
| `/content` content list | `content` | table, column-chooser, view-prefs-toolbar | 🟡 5 selects + submit; constant columns; two-line rows; ↗ glyph | 🔴 title cut to 1 letter | CM-01, CM-05, CM-07, CM-09, CM-11 |
| `/content/{id}` content detail | `content-detail` | panel, button, glyph | ✅ panels and fact grid; Delete is quiet | ✅ | - |
| `/items` items | `items` | table | ✅ "0 items"; 🟡 form above list, submit "Filter", selects | ✅ | CM-05 |
| `/search/list` saved searches | `search-list` | table | 🟡 per-page select, three names for one page | 🟡 1 input under 16 px | CM-05, CM-15, CM-18 |
| `/search/history` search history | `search-history` | table | ✅ empty state + "0 items" | ✅ | CM-18 |
| `/mail` mail | `mail` | table, panel | ✅ compact; 🟢 keyboard hint line when empty | 🟢 hint line shown on a phone | CM-19 |
| `/collections` collections | `collections` | table | 🟡 per-page select + submit Filter; hint line when empty | ✅ | CM-05, CM-19 |
| `/glossary` glossary | `glossary` | none | ✅ one-purpose page | ✅ | - |
| `/help` help | `help` | none | ✅ reading mode, slabs are allowed here | ✅ | - |
| `/profile/settings` search settings | `profile-settings` | none | 🟡 24 px h1, centred white slab, 40+ raw enum engine names | ✅ (engine grid overflows its box by 4 px) | CM-08, CM-17 |
| `/reading-lists` reading lists | `reading-lists` | raw table x2 | 🟡 form above the lists, two hand-built tables | ✅ | CM-08 |
| `/contexts` purposes | `contexts` | table | 🟡 "Per page" select + Apply, two-line rows, indigo button | 🔴 labels cut to 1 letter | CM-01, CM-05, CM-06, CM-07 |
| `/contexts/{id}` purpose detail | `context-detail` | none | 🟡 hand-built white card, 24 px heading | ✅ | CM-06, CM-08 |
| `/guidelines` guidelines | `guidelines` | table | 🟡 submit Filter, raw enum categories, pager with no "Showing X-Y of Z" | 🔴 labels cut to 2 letters | CM-01, CM-13, CM-17 |
| `/questions/new` ask a question | `question-form` | none | 🟡 white slab with tips card, indigo button | ✅ | CM-06, CM-08 |
| `/fetchers` fetchers | `fetchers` | table | 🟡 stat tiles are hand-built cards; empty state contradicts the tiles | 🔴 page scrolls sideways (+392 px) | CM-03, CM-08, CM-16 |
| `/statements` statements | `statements` | table | 🟡 two-line rows, indigo button, submit Filter | 🔴 titles cut to 3 letters | CM-01, CM-05, CM-06, CM-07 |

## Findings

Every finding was seen in a screenshot unless stated. Where a mechanism is not established, it says so.

### CM-01 🔴 Phone: the first column of list tables collapses to 0-3 letters

- **Sees**: on `/questions`, `/statements`, `/corpora`, `/content`, `/contexts`, `/guidelines`, `/forums` at 390 px, the first column (the title or name) is cut to 0-3 letters ("Lega…", "A", "Ame…"), so rows cannot be told apart. `/forums` shows no names at all (the name column measures 0 px).
- **Rule**: tables policy, "primary field first" and the mobile baseline, "tables in a scroller with a sticky first column".
- **Pages and shots**: `/questions` (`shots/questions--390-light.png`), `/statements` (`shots/statements--390-light.png`), `/forums` (`shots/forums--390-light.png`), `/corpora`, `/content`, `/contexts`, `/guidelines`, same naming.
- **Mechanism (partly established)**: the shared table puts the first column in a narrow sticky cell; the other columns have fixed minimum widths and win the space. Whether the fix belongs in the lib or per page is not established.
- **Do** (issue skeleton, one issue in oconeco-ui):
  - Goal: at 390 px the first column of every `oconeco/table` stays readable (at least ~12 characters, truncating with an ellipsis) while the other columns scroll.
  - Constraints: lib change only; no per-app overrides; keep the 44 px touch targets.
  - Acceptance: on `/questions`, `/forums`, `/corpora` at 390 px the title is at least 120 px wide; a Playwright check asserts it; no page-level horizontal scroll.
  - Pointers: `oconeco-ui-lib/src/main/resources/templates/oconeco/table.html`, the sticky-first-column rule, and `docs/mobile-baseline.md`.

### CM-02 🔴 Dark mode: inputs and selects are black on transparent

- **Sees**: with the dark theme on, text boxes and dropdowns keep a transparent background and black text, so typed text and the selected value are unreadable. Measured on `/questions`: input and select background `rgba(0,0,0,0)`, text `rgb(0,0,0)`, contrast 1.00:1; borders are visible (6.70:1) and buttons are fine (16.12:1).
- **Rule**: policy "token colours only"; dark theme is a token set.
- **Page and shot**: `/questions` (`shots/questions--1440-dark.png`); the same controls appear on every form page.
- **Caveat**: the lib does not read `prefers-color-scheme`, so dark shots set `data-theme="dark"` on the root from the client. A real user toggles it the same way, but I did not use the toggle (it writes a preference).
- **Cause not established**: the controls' own base style probably lacks `background-color` and `color` tokens (`static/css/tailwind-input.css`, form-control base styles, is the likely file). I did not diff the lib CSS.
- **Do**:
  - Goal: every `input`, `select` and `textarea` uses the surface and ink tokens in both themes.
  - Constraints: tokens only, no hex; check both corpusminder and the lib's own form styles.
  - Acceptance: on `/questions` in dark, computed input and select contrast is at least 4.5:1; screenshot attached.
  - Pointers: `static/css/tailwind-input.css` in corpusminder-spring, lib form base styles in oconeco-ui-lib.

### CM-03 🔴 Phone: two pages scroll sideways

- **Sees**: `/fetchers` is 392 px wider than the screen and `/concepts/46643` is 135 px wider, so the whole page pans.
- **Rule**: mobile baseline, "no page-level horizontal scroll at 390".
- **Mechanism (established)**: `/fetchers` has a filter chip row that does not wrap (`pages/fetchers.html`, near the stat grid at line 23). `/concepts/46643` has a header action row that does not wrap (`pages/concept-detail.html`, the header `div.flex.gap-3`).
- **Shots**: `shots/fetchers--390-light.png`, `shots/concepts_46643--390-light.png`.
- **Do**: add `flex-wrap` to both rows and add a Playwright assertion (`scrollWidth - clientWidth <= 0` at 390) on both pages; also a sweep for other non-wrapping flex rows. Constraints: no new CSS files; Acceptance: both pages measure no overflow.

### CM-04 🟡 /corpora has 13 columns and the Actions column is clipped

- **Sees**: on a laptop the table runs wide and on a phone the Actions column is off-screen (`shots/corpora--390-light.png`).
- **Rule**: tables policy, glyph cells and one-line rows; "Table settings" menu for column choice.
- **Do**: default to 6-7 columns, move the rest behind the Table settings column chooser, turn Actions into glyph cells. Pointers: `pages/corpora.html`.

### CM-05 🟡 Filter forms with submit buttons, per-page selects and other dropdowns

- **Sees**: `/questions`, `/content`, `/items`, `/contexts`, `/collections`, `/statements`, `/guidelines`, `/search/list` each open with a form (search box, up to 5 selects, a Filter or Apply button and Clear) above the table, and several carry a "Per page" select. 64 such forms in 63 files.
- **Rule**: tables policy, "filters collapsed", "Table settings menu instead of a page-size select", and live filtering.
- **Shots**: `shots/content--1440-light.png`, `shots/contexts--390-light.png`.
- **Decide**: how far to go.
  - Option A: keep forms but move per-page into the Table settings menu and collapse filters (small, mechanical; lib already supports it).
  - Option B: also make filters live (htmx `keyup changed delay`), dropping the submit button (better, needs per-page query work).
  - ✅ Recommend A first, then B per page as pages are touched. Default if silent: A.

### CM-06 🟡 Indigo primary buttons

- **Sees**: "New", "Add", "Search" buttons are indigo (`.btn-primary`), while pages built on `oconeco/button` show the gold button.
- **Rule**: `oconeco/button`, token colours only.
- **Shots**: `shots/questions--1440-light.png`, `shots/statements--1440-light.png`.
- **Do**: point `.btn-primary` at the lib button tokens, then replace hand-built buttons with `oconeco/button` page by page. Pointers: `static/css/tailwind-input.css:851`.

### CM-07 🟡 Rows wrap to two lines

- **Sees**: a title line plus a muted snippet line in each row on `/questions`, `/content`, `/statements`, `/contexts`.
- **Rule**: tables policy, "one-line rows".
- **Do**: move the snippet into the expandable row (the lib's chevron cue) and keep one line.

### CM-08 🟡 Hand-built cards, white slabs and 24 px headings

- **Sees**: `/concepts/46643` mixes real panels with white slabs; `/contexts/7`, `/profile/settings`, `/questions/new` are single centred white slabs with a 24 px heading; `/reading-lists` and `/dashboard` use hand-built tables and cards. Concept detail alone has hand-built cards at lines 112, 118, 235, 396, 407.
- **Rule**: "every card is an `oconeco/panel`" (panels collapse and resize), type scale 11 / 12.5 / 14 / 16 / 20 px, no `p-6` slabs.
- **Do**: convert page by page, starting with the five most visited (dashboard, concept detail, profile settings, contexts detail, question form). 662 cards is a ratchet target, not one issue.

### CM-09 🟢 `title=` tooltips

- 339 in 107 templates plus 50 lines in 20 Kotlin files (the `/content` source cell and `↗` link are built in `ContentController`). The policy forbids `title=`; use the hover card or aria-label.
- **Do**: add `title=` to the corpusminder `ui-lint` ratchet baseline, then burn it down. Pointers: `scripts/ci/ui-lint.sh`.

### CM-10 🟡 83 routes use a hand-written table

- Routes with a raw `<table>` and no `oconeco/table` (e.g. `/reading-lists`, `/concepts` panes, `/dashboard`). Rule: tables policy. **Do**: migrate, starting with user-facing pages (not admin). Group with CM-04/CM-07 in one tracking issue.

### CM-11 🟢 `↗` glyph in Kotlin-built cells

- Six template uses plus 8 lines in 6 Kotlin files; `/content` shows ↗ beside every source. Rule: glyph cells should use the lib entity icons. **Do**: replace with the lib external-link glyph; pointer `ContentController.kt:673`.

### CM-12 🟡 Breadcrumbs clip

- On `/dashboard` and `/discover` the last crumb is cut ("W. Pick wher…"). Rule: no rule: gap (the breadcrumb is chrome, not covered by the policy). **Do**: truncate the middle crumbs, not the last; pointer `layouts/main.html` breadcrumb nav (~lines 436-490).

### CM-13 🟡 No item count or "Showing X-Y of Z"

- `/forums` has no count; `/guidelines` pager says only "Page 1 of 2". Rule: tables policy, "item count". **Do**: add the lib count line.

### CM-14 🟡 `localStorage` for view prefs

- 53 uses in 14 files (panel-collapse.js 9, main.html 9, concept-vocab-panels.js 8, concept-tree-wunderbaum.js 5). Rule: "no `localStorage` for view prefs".
- **Decide**: which uses are view preferences and which are drafts or caches?
  - Option A: move all view prefs to the server-side user prefs (matches policy; cost: one table and endpoint).
  - Option B: allow collapse state in `localStorage` (cheap, breaks the rule).
  - ✅ Recommend A. Default if silent: nothing changes. I did not classify each of the 53 uses.

### CM-15 🟡 Phone: inputs under 16 px

- `/corpora/18` has 6 inputs and `/search/list` 1 under 16 px, so iOS zooms on focus. Rule: mobile baseline, "≥16px inputs". **Do**: set the form-control base to 16 px at phone width.

### CM-16 🟡 /fetchers empty state contradicts the tiles

- The stat tiles show counts while the list says there are none (`shots/fetchers--1440-light.png`). Also the tiles are hand-built cards (`pages/fetchers.html:23`). **Do**: use one source for both; use `oconeco/panel`.

### CM-17 🟢 Raw enum names shown to users

- `POSTGRES_FTS`, `CANDIDATE_COVERAGE_EQUITY`, `UNVERIFIABLE` appear as written in code on `/profile/settings` (40+), `/guidelines`, `/statements`. Rule: no rule: gap. **Do**: display labels via the existing state pill or a label map.

### CM-18 🟡 Three names for one page

- Saved searches, search history and recent searches name overlapping pages (`/search/list`, `/search/history`, the Recent Searches panel on `/discover`). Rule: no rule: gap. **Decide**: A) merge into one "Searches" page with tabs; B) keep and rename for clarity. ✅ Recommend A. Default if silent: nothing.

### CM-19 🟢 Hint lines and empty panes

- `/mail` and `/collections` show the keyboard hint line when empty; `/concepts` has two empty panes taking two thirds of the width; the omnibar placeholder is clipped on a phone ("search for an"). **Do**: hide hints when there are no rows; shorten the placeholder at 390.

### CM-20 🟡 `hx-confirm`

- 46 uses in 31 files; the policy forbids `hx-confirm` (use the lib confirm dialog). I did not trigger any, since they sit on write actions. **Do**: replace with the lib dialog and add it to the ui-lint ratchet.

### CM-21 🟢 Raw URLs break mid-word

- On `/questions/556` long URLs wrap anywhere (`shots/questions_556--390-light.png`). **Do**: `overflow-wrap: anywhere` on the answer body is fine; use link truncation in the lib. Lowest priority.

## What is already good

- `/content/375467`, `/forums/2`, `/mail`, `/glossary`, `/help`, `/search/history` pass the rules on desktop and phone (panels, bands, empty states, "0 items").
- All 10 raw `keydown` handlers carry a `keymap-exempt` reason and touch only their own input.
- The mobile shell (drawer nav, omnibar, 44 px header controls) works on all 28 pages; no page other than the two in CM-03 overflows.
- A `ui-lint` ratchet already exists, so burn-down issues can be enforced.

## Method and limits

- App code: depth-1 clone of corpusminder-spring at `/tmp/cm/src` (read-only).
- Screenshots: Playwright with system Chrome, logged in as the low-privilege ux-bot; GET only, nothing clicked. `capture.js` hides the first-visit privacy dialog with CSS (clicking its button writes a preference). Credentials were not printed or committed.
- Dark mode was forced by setting the theme attribute on the page, not through the toggle.
- Admin pages (129 routes) were audited from code only: ux-bot gets 403 there.
- Mobile emulation widens the viewport when content overflows, so overflow was measured as `scrollWidth - clientWidth` against 390.
- Inventory and grep numbers are regex heuristics (stated above), not a parser; expect a few percent error either way.
- Phone shots of all 28 pages were eyeballed; desktop and dark were checked on a subset (montages), plus computed-style measurements for CM-02.
- Pages marked "not inspected closely" in the scorecard were judged on metrics only.

## Files

`capture.js` (screenshots and measurements), `grep-counts.pl` and `.tsv`, `routes.pl` and `routes-raw.tsv`, `inventory.pl` and `inventory.tsv`, `shots/`.
