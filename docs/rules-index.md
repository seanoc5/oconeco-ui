# OconEco UI rules index

*Browse-only index of every binding rule in the UI guidance, one line each, with a stable id. Built 2026-12-10 for oconeco-ui#198 from `skill/SKILL.md` (the working summary) and `docs/oconeco-ui-policy.md` (the source of truth). It adds no rules and changes none; where the two disagree the policy wins. The history of who asked for what is in [`operator-corrections.md`](operator-corrections.md); contradictions, gaps and open choices are in [`proposals/2026-12-10-guidance-review.md`](proposals/2026-12-10-guidance-review.md).*

## How to read this

- **Id:** `UI-<AREA>-<nn>`. Ids are permanent: a retired rule keeps its id and is marked *retired*; a new rule takes the next free number in its area. Never renumber.
- **Where:** `SK` = `skill/SKILL.md`, `POL` = `docs/oconeco-ui-policy.md`; then the section. A rule that appears in both is **one** line here, with both places named.
- **Date:** the decision-log date where there is one. `2026-10-07` means "in the first decided policy" (no separate log row).
- **From:** the issue or PR that decided or built it. `cm#` = corpusminder-spring, `sam#` = SAMlytics, `fand#` = fand-app; bare `#N` is oconeco-ui. `Q#` is a numbered question in POL section 11.
- **⚠** marks a rule involved in a contradiction or an in-flight change; the review proposal says which (`C#` contradiction, `G#` gap, `F#` in flight).
- Area codes: GEN general · FRM app frame and chrome · TBL tables · PGR pager and paging · FLT filters · PNL panels · DET detail pages · FRS forms, editing, settings, undo, state pill · JOB job status · KEY keyboard · OMN omnibar · NAV menu registry and palette · COL colour, themes, type · VIZ word clouds · MOB mobile · BRW browsers · TPL templates, HTMX, Kotlin, tooling.

## Counts

218 rules in 16 areas (GEN 11, FRM 12, TBL 55, PGR 5, FLT 3, PNL 13, DET 15, FRS 15, JOB 6, KEY 23, OMN 13, NAV 8, COL 11, VIZ 4, MOB 10, TPL 14); the browsers area has no rule yet. Recount with `grep -c "^| UI-" docs/rules-index.md`. Findings: [proposals/2026-12-10-guidance-review.md](proposals/2026-12-10-guidance-review.md).

## General (GEN)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-GEN-01 | The audience is one keyboard-first power user on a desktop browser; information density and clear hierarchy beat looks. | SK intro; POL P1 | 2026-10-07 | policy v0.2 |
| UI-GEN-02 | Design for 1440–1920px wide (minimum supported 1280px); pages use the width as a three-region workspace (nav · main · optional right detail panel), never a centred 800px column. Data pages: no `max-w-3xl`/`container` centring, ≥25 rows visible at 1080p. | POL P1 | 2026-10-07 | policy v0.2 |
| UI-GEN-03 | Density by default: body 13–14px, table rows 28px (compact, default) or 34px, padding steps 4/8/12/16px only, no hero headers, page title appears once, no `p-6`/`py-4` in data regions. ⚠ C6 | POL P2 | 2026-10-07 | policy v0.2 |
| UI-GEN-04 | Hierarchy beats prettiness: regions have visible 1px borders (≥3:1) and a tinted header band; labels small and semibold, values regular full-contrast ink; controls look like controls (bordered, filled inputs; filled or outlined buttons; coloured links); one accent for actions; status colours never decoration. | POL P3 | 2026-10-07 | policy v0.2 |
| UI-GEN-05 | The mouse is optional: every action is keyboard-reachable, frequent ones have a single key, focus is always visible, and after an HTMX swap focus lands somewhere sensible (Tab order follows reading order). | POL P4 | 2026-10-07 | policy v0.2 |
| UI-GEN-06 | Tooltips are always `oconeco/hover-card` popovers (hover ~400ms, keyboard focus, or `i`), never `title=`; an `aria-label`/`aria-describedby` still carries the accessible name. The only `title=` left is on `<abbr>` and the `<title>` element. ⚠ C3 | SK Detail pages; POL §3 Components | 2026-12-07 | #180 |
| UI-GEN-07 | Every shared component lives in `oconeco-ui-lib` (submodule `oconeco-ui/` in each app); a new shared piece is proven in corpusminder, then moved into the lib. Do not invent a one-off component a shared one will replace. | SK Where each app stands; POL §10 | 2026-10-15 | #7, Q2 |
| UI-GEN-08 | Challenge smells anywhere, prototypes included (duplicated markup, inline scripts, entities passed to templates, ad-hoc `keydown` listeners, literal colours): fix them where you touch them or file a follow-up; never copy them. | SK Where each app stands; POL §10 | 2026-10-07 | Q1 |
| UI-GEN-09 | Precedence among guidance: the policy doc wins over the skill; a repo's CLAUDE.md wins on repo-specific syntax gotchas. Each repo's CLAUDE.md keeps two lines pointing at the skill and `/admin/ui-kit`. | SK intro; POL §10 | 2026-10-07 | policy v0.2 |
| UI-GEN-10 | Edit the skill only in this repo's `skill/` directory (never `~/.claude/skills/oconeco-web-ui`, a copy the git hooks overwrite); record a decided rule in the skill **and** the policy decision log; discussion belongs in corpusminder's OconEco › IT/Apps forum, not here. | SK intro; POL §10 | 2026-10-15 | guidance move |
| UI-GEN-11 | The UI-change checklist applies to every change: render at least one affected page (and a keyboard pass for anything interactive), and list smells you saw but did not fix as follow-ups in the PR. | SK Checklist | 2026-10-07 | skill v1 |

## App frame and chrome (FRM)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-FRM-01 | Header bar is 44px: logo · app name · breadcrumb · omnibar (centred, wide) · notifications · profile menu. Weight comes from colour, not height. | SK App chrome; POL §8 | 2026-10-15 | header height decision |
| UI-FRM-02 | The logo always goes to the app's home; "Resume" is a separate link beside the logo (and the omnibar's first item when opened empty), never the logo's behaviour. | SK App chrome; POL §8 | 2026-10-07 | Q7 |
| UI-FRM-03 | The breadcrumb replaces the duplicate in-page title: one title per page, no repeated h1. | SK App chrome; POL P2, §8 | 2026-10-07 | policy v0.2 |
| UI-FRM-04 | Profile menu, in order: Signed in as (name, roles, provider) · Settings · Keyboard shortcuts · Help (the app's "Using <app>" forum) · About · Theme · Log out. | SK App chrome; POL §8 | 2026-10-07 | policy v0.2 |
| UI-FRM-05 | About is visible to every signed-in user: app, version, git commit, build time, start time, environment (from `BuildProperties`/`GitProperties`), plus links to the changelog and Help. | SK App chrome; POL §8 | 2026-10-07 | policy v0.2 |
| UI-FRM-06 | Sidebar command button: bottom of the sidebar directly above the Focused/Complete toggle; a box-shaped *button* (never a second input), placeholder "Go to page or action…", `Ctrl K` hint, tooltip "Search for pages, actions and menu options (Ctrl+K)"; opens the omnibar frozen to Command. Never label a Command-mode trigger plain "Search". An app without a palette builds one first. | SK App chrome; POL §8 | 2026-10-08 | sidebar command button |
| UI-FRM-07 | The left menu and header are one frame in one colour (or only the menu coloured, with a light header); never two different strong colours. The frame is set apart from content by colour or a line. | SK App chrome; POL §8 | 2026-10-31 | L3 |
| UI-FRM-08 | Each app has its own favicon (shape + palette colour: corpusminder square with tri-band, fand-app circle, SAMlytics hexagon, civicstrata shield), SVG + ICO + 180px apple-touch, linked from every layout including login and error pages and permitted in security. | SK App chrome; POL §8 | 2026-11-29 | #117 |
| UI-FRM-09 | No footer on working pages; a quiet version number at the menu bottom is fine; never colour or emphasise a footer. | SK App chrome; POL §8 | 2026-10-31 | L3 |
| UI-FRM-10 | No right-hand menu: the right column is an optional details panel that belongs to the page, can close or collapse below the main column, and is never the only way to reach a place. | SK App chrome; POL §8 | 2026-10-31 | L3 |
| UI-FRM-11 | Every app: coloured left menu (medium to dark), lightly tinted main area in the same colour family (never plain white), omnibar top-centre, Focused/Complete toggle; bold enough to show hierarchy, not "airy". | SK Colour and themes; `app-palettes.md` | 2026-10-15 | app colours |
| UI-FRM-12 | The app's default menu colours: corpusminder Charcoal + green/blue/gold tri-band, fand-app green, civicstrata blue, SAMlytics teal with a dark teal menu, spring-search-tempo slate/indigo. Dark menus keep their backgrounds; the active item gets a 3–4px left-edge stripe in the app's logo colour via `--menu-active-edge`. | SK Colour and themes; POL §12 | 2026-11-08 | #52 |

## Tables (TBL)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-TBL-01 | Primary field first: label → name → title → url → "Untitled #id" (`Labeled.displayLabel`), column 1 after the leading type glyph, linked to the detail page, and the default sort. ⚠ C1 | SK Tables 1; POL §5 Primary field | 2026-10-07 | policy v0.2 |
| UI-TBL-02 | No id column: id (with copy), uuid, created and updated go in the hover card on the primary field (opens after ~400ms hover or on keyboard focus / `i`; an HTML `popover`, never `title=`). | SK Tables 2; POL §5 Ids | 2026-10-07 | policy v0.2 |
| UI-TBL-03 | Sortable headers with ▲/▼ and `aria-sort` on **every** column of every table and sub-table (`oconeco/table` or hand-written); a column that cannot sort says why in its header hover card. | SK Tables 4; POL §5 Paging and sorting | 2026-12-07 | #180 (reaffirmed) |
| UI-TBL-04 | State lives in the URL (`hx-push-url`, `hx-include` across controls): reloading a filtered, sorted view shows the same rows. Sort, filter, page and search engines are all in the query string. | SK Tables 6; POL P7 | 2026-10-07 | policy v0.2 |
| UI-TBL-05 | Search engines are chips, Keyword·Solr (default) and Semantic·pgvector, plus more later; the selection is remembered per user per table. | SK Tables 8; POL §5 Search engines | 2026-10-07 | Q6 |
| UI-TBL-06 | With 2+ engines the search bar offers a side-by-side narrow compare: one column per engine (rank, primary field, one-line snippet), items found by one engine highlighted, hover highlights the same item across columns. | SK Tables 8; POL §5 Search engines | 2026-10-07 | Q6 |
| UI-TBL-07 | Dense: table text 12.5px, cells about `px-3 py-1.5`, no cards on index pages, no `p-6` slabs. ⚠ C6, C8 | SK Tables 9 | 2026-10-07 | skill v1 |
| UI-TBL-08 | Numbers use `tabular-nums` and are right-aligned. | SK Tables 9; POL §3 Tokens | 2026-10-07 | policy v0.2 |
| UI-TBL-09 | Dates are compact: `now`, `12 min`, `3 h`, `2 d`, `3 wk`, `2 mo`, `1 y` (`Cell.agoCompact`) or absolute `MM-dd` this year / `yyyy-MM-dd` earlier (`Cell.dateCompact`); the full form ("2 months ago — Tuesday 2026-10-03 15:15 EST", server zone, 24h) is always in the hover. | SK Tables 9; POL §3, §5 Dates | 2026-12-07 | #176 |
| UI-TBL-10 | Empty (`—`) and zero cells render muted at ~25% opacity (`.cell-empty`; the lib does it). | SK Tables 9; POL §5 Dates | 2026-12-07 | #176 |
| UI-TBL-11 | A column's `title` is a header hover card (never `title=`); any non-obvious or glyph column header says what the column is, its values and why a cell may be blank. | SK Tables 9, Full by default; POL §5 | 2026-12-07 | #176 |
| UI-TBL-12 | Freshness colour is one green that fades with age (`--fresh-1`…`--fresh-4`, apart from `--ok/--warn/--bad`), on a fast (days/weeks) or slow (months/years) scale per table; never red; the words carry the meaning. | SK Tables 9; POL §5 Dates | 2026-11-19 | #80 |
| UI-TBL-13 | Row states: hover is a light tint (`--row-hover`); selected (keyboard-cursor row, or last clicked/expanded row) is a heavy tint (`--row-selected`) plus a 3px accent left bar, kept when the pointer leaves, unchanged by hovering it (`data-selected`). | SK Tables 9; POL §12 | 2026-12-08 | #178 |
| UI-TBL-14 | The expand cue is a muted chevron `▸` (60% opacity until row hover, turns when open), never `↗` (retired; the pop-out icon replaces it); a table with no expand mode draws its `entityIcon` or nothing, never a generic expand arrow. ⚠ F5 | SK Tables 9; POL §5 Dates, §12 | 2026-12-08 | #176, #178 |
| UI-TBL-15 | A categorical column with about 10 or fewer values (content type, status, kind) is a glyph cell (`Cell.glyph(key, label, colorToken, icon)`): ~14px coloured icon, label in a hover card, `aria-label` + sr-only text, `data-glyph` key for sort/filter, narrow column (`widthRem` ≈ 3). More values keep the text badge. | SK Tables 9; POL §5 Glyph cells | 2026-12-08 | #179 |
| UI-TBL-16 | Content type uses the shared map (`Cell.contentType`, 16 types, `--type-*` tokens defined in every theme at 4.5:1); an unknown type shows a neutral dot with its raw name; a new type is one map line plus one token per theme. | SK Tables 9; POL §5 Glyph cells | 2026-12-08 | #179, #184 |
| UI-TBL-17 | Dates default to the stacked `Cell.dateStacked(instant)` (compact date over muted `today`/`yesterday`/`4 wk`/`2 y`, full form in the hover) where row height allows; one-line rows use `Cell.dateCompact`. | SK Tables 9; POL §5 Glyph cells | 2026-12-08 | #179 |
| UI-TBL-18 | Private/public is one shared visibility glyph (`oconeco/visibility :: glyph`, `Cell.visibility`): lock in `--vis-private` (purple) for private, globe in plain ink for public; narrow "Vis" column (`widthRem` ≈ 4); words in `aria-label` and sr-only text; unknown state shows its raw name muted; display only. ⚠ C3 | POL §5 Visibility glyph | 2026-12-07 | #166 |
| UI-TBL-19 | An empty state says why it is empty (filters active? "No concepts match 'foo' with 2 filters, clear filters"). | SK Tables 10; POL §5 Also standard | 2026-10-07 | policy v0.2 |
| UI-TBL-20 | Per-view settings live in one "Table settings" menu per table (`oconeco/column-chooser :: chooser(table)`): a Rows per page section, then Columns (pick and order), and any future setting as another section. Never another settings button. ⚠ F3 | SK Tables 10 | 2026-11-09 | cm#1283, cm#1329 |
| UI-TBL-21 | Column order is the `cols=` order; pinned columns stay first; move up/down buttons or Alt+↑/↓ in the chooser; "Reset to default" sends `cols=_default`. | SK Tables 10, Also standard; POL §5, §12 | 2026-11-09 | #66 |
| UI-TBL-22 | Columns: drag a header to reorder, drag its edge to resize, double-click resets, saved as view prefs, built last. ⚠ C2 | SK Full by default; POL §5 | 2026-11-19 | #80, Q5 |
| UI-TBL-23 | View preferences (columns, density, page size, engines, filter panel open) are server-side in `user_view_prefs(user_id, view_key, prefs jsonb)`, never `localStorage` except throwaway UI state; each save replaces the whole view (blank = app default, last save wins). ⚠ G2 | SK Tables 11; POL §5 Saved preferences | 2026-10-08 | policy v0.2 |
| UI-TBL-24 | Saved prefs apply only on a fresh load: a request with *any* table parameter uses only its own parameters plus app defaults, never gap-filled from saved prefs, so two tabs stay independent. | SK Tables 11; POL P7, §5 | 2026-10-08 | policy v0.2 |
| UI-TBL-25 | Every table is full (settings menu, sort, filters, search, pager, click-to-expand). A simple list is a `TableModel` opt-out with a one-line reason in the code; each app's lint counts opt-outs as a ratchet. | SK Full by default; POL §5 | 2026-11-19 | #80 |
| UI-TBL-26 | Content never sets the table's width: `width: 100%`, primary column takes the rest, sized columns keep their width, others fit content up to a cap (`maxWidthRem`, else 16rem); opt out with `wrapRows(reason)`; fixed layout only where every non-primary column has a width. | SK Full by default; POL §5 | 2026-11-20 | #82, #83 |
| UI-TBL-27 | A collapsed row is exactly one line: every text cell `truncate` (+ `min-w-0` on flex children), never wrapped, scrolled or `line-clamp`; fuller text goes in the cell's hover card. | SK Full by default; POL §5 | 2026-11-19 | #80 |
| UI-TBL-28 | The label and the row's pop-out icon (UI-TBL-56) are its links to the detail page (real `<a>`s, so Ctrl/middle-click works); the leading type glyph is the expand button (`aria-expanded`, `aria-controls`); there is no chevron column; an open row has a left accent border and raised background. ⚠ F5 | SK Full by default; POL §5 | 2026-11-28 | #107 |
| UI-TBL-29 | A click anywhere else on a row expands it to 3–5 lines (fuller text, cut-off cells, author/origin, compact edit form), one row open at a time; a click that ends a text selection does nothing. | SK Full by default; POL §5, Q9 | 2026-11-19 | #80 |
| UI-TBL-30 | In a workspace with a details panel (lists above a full-width panel), a row click loads the details panel instead of expanding; rows stay one line (plus a snippet line). | SK Full by default; POL §5 | 2026-11-19 | #80 |
| UI-TBL-31 | "Show all" and its overlay are retired: the expanded row grows to fit the full text (scrolling inside the panel past ~half its height) and shows every field the collapsed row cut off plus fields it has no column for; a row with nothing more to show has no expand. | SK Full by default; POL §5 | 2026-12-07 | #180, #181 |
| UI-TBL-32 | Row actions are glyphs in a narrow last column, each with a hover card (name + key) and `aria-label`; more than three go in a ⋯ menu. Destructive row actions are a glyph only (Undo covers mistakes). ⚠ C2 | SK Full by default; POL §5, Q7 | 2026-11-19 | #80 |
| UI-TBL-33 | Badges never wrap or clip: a short label, or glyph + word ("✦ Suggested"), with the full wording in the hover card. | SK Full by default; POL §5 | 2026-11-19 | #80 |
| UI-TBL-34 | Build order: one-line rows › click-to-expand › dates and freshness › glyph actions › column reorder/resize. Every table option ships with a `tests/js/specs` browser test (run on PRs that touch lib JS/templates or `tests/js`, and nightly). | SK Full by default; POL §5 | 2026-11-19 | #80 |
| UI-TBL-35 | Long text is cut off on its line; the hover card shows up to about a paragraph (~400 characters); the full content is in the expanded row. | SK Full by default; POL §5 | 2026-11-19 | #80, Q9 |
| UI-TBL-36 | Density yields to importance only for named exceptions; today one: a search/match table may add **one** full-width, highlighted, cut-off snippet line spanning the columns after the glyph. | SK Full by default; POL §5 | 2026-11-19 | #80 |
| UI-TBL-37 | A near-constant column (Active = Yes) is hidden by default and becomes a filter defaulting to that value. | SK Full by default; POL §5 | 2026-11-19 | #80 |
| UI-TBL-38 | Future dates read "in 3 days", "in 2 weeks" and go absolute more than a month away, the same as past dates. ⚠ C5 | SK Full by default; POL §5 | 2026-11-19 | #80 |
| UI-TBL-39 | Deadlines are coloured by side, not age: future green (`--due-open`), past brown with the word "closed" (`--due-closed`); never blue (reads as a link) or red (reads as an error); purple is the fallback if brown fails the colour-distance check. | SK Full by default; POL §5 | 2026-11-19 | #80 |
| UI-TBL-40 | Per-row notes, verdicts and tags are edited on the row (expanded row or inline glyphs), never in a form above the list; a form that creates a row is a "+ Add" button opening a one-line composer. Row widgets are the verdict (yes/no/unsure + note + tag). | SK Full by default; POL §5, Q8 | 2026-11-19 | #80 |
| UI-TBL-41 | Boost · Bury · Note works on hand-selected text and on search highlights (Solr `<mark>`s) as one signal; each annotation stores document, span, action and whether manual or engine-highlighted. | SK Full by default; POL §5, Q10 | 2026-11-19 | #80, #88 |
| UI-TBL-42 | Inline editing is an expandable row holding a compact subset of the edit form (same `ui/field` fragments) with per-field autosave; in-cell editing is reserved for one or two "hot" columns declared in the `TableModel`. A separate edit page is optional. | SK Tables 7; POL §5 Inline editing | 2026-10-07 | policy v0.2 |
| UI-TBL-43 | Standard extras on every table: sticky header, checkbox column + bulk-action bar (≥1 selected), loading indicator on the table only, an error row instead of a blank table. | POL §5 Also standard | 2026-10-07 | policy v0.2 |
| UI-TBL-44 | Item count: every table shows the **filtered** total at the bottom always ("0 items" when nothing matches, never a hidden bar); also at the top on `xl` (1280px)+ for tables with 6+ body-content columns; `TableModelBuilder.topCount(true/false)` (`showTopCount`) forces it; below the threshold the top bar keeps Previous/Next and drops only the count text; `oconeco/mini-table` keeps its header-band count. | SK Tables 3; POL §5, §12 | 2026-11-28 | #102 |
| UI-TBL-45 | Hand-written tables must meet the same rules (SK rules 1–12); a raw `<table>` outside `oconeco/table` is a lint finding. | SK Tables (end) | 2026-10-07 | skill v1 |
| UI-TBL-46 | A hierarchy is a tree table, not a separate widget: `TableModelBuilder.tree(expandToDepth, expandAncestorsOf)` with pre-order rows and `TableRow.depth`; same columns; indent ~1rem/level + ▸/▾ toggle + glyph + label; collapse is client side (`table-tree.js`, loaded next to `table-expand.js`); ←/→ collapse/expand or move to parent/first child (ARIA treegrid); j/k skip hidden rows. | SK Full by default; POL §5 Tree tables | 2026-11-28 | #106 |
| UI-TBL-47 | Tree tables have sorting and paging off (the table says why); search and filters apply and a matching descendant keeps its ancestors (`TreeRows.keepMatchesWithAncestors`); a tree row cannot have `pollHref` (`build()` fails fast); lazy subtrees are not built. | SK Full by default; POL §5 Tree tables | 2026-11-28 | #106, #109 |
| UI-TBL-48 | Sub-tables: any list inside a detail page that can grow past its default size is a real table, never a silent "first N" (a list cut short without a pager says "newest N of M" and that is duct tape). | SK Sub-tables; POL §5 Sub-tables, Detail pages | 2026-10-21 | sub-tables |
| UI-TBL-49 | Sub-tables default to 10 rows (index pages 20), with the same size choices and role clamp; the size is set in the table's own Table settings menu. | SK Sub-tables; POL §5 Sub-tables | 2026-10-21 | sub-tables |
| UI-TBL-50 | A sub-table scrolls inside its panel with a bounded height and sticky header, with a pager at the top and bottom showing "Showing X–Y of Z". | SK Sub-tables; POL §5 Sub-tables | 2026-10-21 | sub-tables |
| UI-TBL-51 | Sub-tables have sortable headers and a search-as-you-type box on the panel header (`delay:300ms`, filters the primary field); filter chips only for columns with a few values, otherwise no filter panel. | SK Sub-tables; POL §5 Sub-tables | 2026-10-21 | sub-tables |
| UI-TBL-52 | Sub-table URL params carry a per-table prefix via `@Qualifier("x") Pageable` (`x_page`, `x_size`, `x_sort`, `x_q`, `x_view`) so tables never collide. | SK Sub-tables; POL §5 Sub-tables | 2026-10-21 | sub-tables |
| UI-TBL-53 | Alternate sub-table views (fat/thin, table/tree) are a panel-header toggle `<prefix>_view`, saved as a view pref; every view keeps the same columns, search and paging rules. | SK Sub-tables; POL §5 Sub-tables | 2026-10-21 | sub-tables |
| UI-TBL-54 | In a sub-table a row click or the leading glyph expands (more fields and a preview); the label link or Enter opens the detail page. | SK Sub-tables; POL §5 Sub-tables | 2026-11-19 | #80 |
| UI-TBL-55 | Pipeline-status glyphs: one compact glyph per stage, empty when the stage has not run, last-run date in the hover card; sizes show the most useful number in text size, the other in the hover card. | SK Sub-tables; POL §5 Sub-tables | 2026-10-21 | sub-tables |
| UI-TBL-56 | Every row with a detail URL has a pop-out icon: a real `<a href>` in the narrow last column (~14px, muted until row hover, hover card "Open detail page (o)", `aria-label`); a click on it never toggles the row; rows without a URL get none. Default glyph Box arrow; `/admin/ui-kit` shows Box arrow, Side panel, Corners. | SK Full by default; POL §5 | 2026-12-09 | #195 |

## Pager and paging (PGR)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-PGR-01 | Server-side paging with Spring's native params `page`, `size`, `sort=field,dir`, bound with `Pageable` + `@PageableDefault`/`@SortDefault`; no new `sortBy/sortDir/direction` variants. | SK Tables 3; POL §5 Paging and sorting | 2026-10-07 | policy v0.2 |
| UI-PGR-02 | Page size defaults to 20; choices 10/20/50/100/200 for everyone, plus 500/1000 for POWER_USER and above. ⚠ F3 | SK Tables 3; POL §5 | 2026-10-14 | cm#1329 |
| UI-PGR-03 | The server enforces the role limit: an over-limit `size` is clamped, never trusted from the URL; a heavy page may cap lower with a stated reason, never higher. | SK Tables 3; POL §5 | 2026-10-14 | cm#1329 |
| UI-PGR-04 | The pager goes at the top **and** bottom and shows "Showing X–Y of Z"; never page in the controller without rendering a pager. | SK Tables 3; POL §5 | 2026-10-07 | policy v0.2 |
| UI-PGR-05 | Never a separate page-size `<select>`; rows per page lives in the Table settings menu (see UI-TBL-20). ⚠ F3 | SK Tables 10 | 2026-11-09 | cm#1283 |

## Filters (FLT)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-FLT-01 | Filters sit in an `oconeco/filters :: panel` above the table, collapsed by default unless a filter is active (then open); the band shows the active count ("Filters (2)") so a filtered view never looks unfiltered. ⚠ F1 | SK Tables 5; POL §5 Filters | 2026-10-07 | policy v0.2 |
| UI-FLT-02 | The filter panel's open/closed state is remembered per user per table. | POL §5 Filters; SK Tables 11 | 2026-10-07 | policy v0.2 |
| UI-FLT-03 | Text search is debounced (`delay:300ms`). | SK Tables 5 | 2026-10-07 | skill v1 |
| UI-FLT-04 | Filters apply on change, with no "Filter" button: select, checkbox, radio and date at once, text after `delay:300ms` or on Enter; the request is an in-place htmx GET with `hx-push-url`, back to page 1, keeping sort/cols/size. A `<noscript>` Apply is the only submit button. | SK Tables 5; POL §5 Filters | 2026-12-09 | #191 |
| UI-FLT-05 | A real "Clear filters" button (`btn-secondary`, not a text link) shows only while a filter is active; it resets every field and applies. Esc inside a field never clears it. | POL §5 Filters | 2026-12-09 | #191 |

## Panels (PNL)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-PNL-01 | Every card is a panel: any bordered, titled box (main column included) is `oconeco/panel :: panel`/`panelx`/`panellevel` (`panellevel` for a non-h2 title), never hand-built markup; hand-built cards are a lint ratchet. | SK Where each app stands, Detail pages; POL §3 Components | 2026-11-12 | cm#2343 |
| UI-PNL-02 | Every panel collapses (chevron in the band, built into the fragment). | SK Where each app stands; POL §3 | 2026-11-07 | #32 |
| UI-PNL-03 | Height resize is on by default: `resize-y overflow-auto` plus a `min-h-*` in `bodyClass`; opt out only with a template comment, for content that cannot grow (a fixed fact block, a one-line form). ⚠ F4 | SK Where each app stands; POL §3 | 2026-11-12 | cm#2343 |
| UI-PNL-04 | Panels never resize sideways. Width belongs to the layout: on `lg`+ a page with two or three content columns gets `oconeco/split :: handle` (drag, double-click resets, arrow keys on the handle; start column held to 30–80%; saved as `widthPct`); below `lg` the columns stack with no handle. Load `panel.js` and `split.js`. | SK Where each app stands; POL §3 | 2026-11-17 | #75 |
| UI-PNL-05 | Open/closed state, height and column width are remembered per user, server-side (`PanelState`, `panelStates` model attribute, `oconeco-panel-prefs-url` meta), never `localStorage`; each app registers one `PanelStatesAdvice` bean and never widens its component scan to `com.oconeco.ui`. | POL §3; `oconeco-ui-lib.md` | 2026-11-07 | #32, #45, #47 |
| UI-PNL-06 | `oconeco/mini-table` is a `panelx` card keyed `<tableId>-card` (also its swap target), entity icon in `titleAside`, row count in `headerRight`; `heightPx` is ignored (body scrolls up to 80vh). | POL §3 | 2026-11-08 | #34 |
| UI-PNL-07 | Resizing a panel resizes what is in it: the body is a flex column; a table/list fills the height and scrolls inside with a sticky header and visible pager; dragging down shows more rows, up fewer; never blank space or clipped content; a panel stops growing at its content's height. ⚠ F4 | SK Detail pages; POL §5 Panels | 2026-12-07 | #180, #181 |
| UI-PNL-08 | A click anywhere on the header band folds or unfolds the panel; controls in the band (search, toggles, buttons, links, count) keep their own click; a click ending a text selection does nothing; pointer cursor and hover tint on the band. | SK Detail pages; POL §5 Panels | 2026-12-07 | #180, #181 |
| UI-PNL-09 | Every panel title has a hover card (`help` argument) saying in one or two plain sentences what the card is for (what it lists, where data comes from, what the count counts, keys, a "More" link); it replaces the muted explanation line above the card; a panel without help is a lint warning, not an error. | SK Detail pages; POL §5 Panels | 2026-12-07 | #180, #181 |
| UI-PNL-10 | Every section is a bordered panel with the same thin `bg-band` header (14px semibold title, count or toggle at the right); no `shadow p-6` cards, no 18px+ section headings. | SK Detail pages; POL §5 Detail pages | 2026-10-22 | cm#1476, cm#1492 |
| UI-PNL-11 | An empty panel (no rows, no text, only an "add" form) starts collapsed (`panelopen`, `defaultOpen=false`); once the viewer opens or closes a panel that saved state always wins, both ways; at most one composer is open by default (the page's main next action). | SK Detail pages; POL §5 Detail pages | 2026-12-04 | #142 |
| UI-PNL-12 | Basic/Advanced view: a detail page marks advanced panels with `panelview(..., advanced, count)` and puts one `oconeco/view-mode :: viewMode(pageType)` toggle (label "View", key `v`) in its header; Basic (default) hides advanced panels and says "Advanced view: N items" when they hold data; saved per user per page type; a deep link to a hidden panel reveals it for that visit without saving. | SK Detail pages; POL §5 Detail pages | 2026-12-04 | #142, #144, #148 |
| UI-PNL-13 | Display taxonomy (opt-in): `oc-standing-exploratory` / `panel :: panelcue` (dashed border for exploratory containers, origin as hue + glyph + words, lock chip for power-user content) only where an app has a real official-versus-exploratory distinction (today fand-app); unmarked panels count as official; never colour-only; the app renders `data-display` on `<body>` on load. | SK Colour and themes; POL §12 | 2026-11-08 | #4 |

## Detail and edit pages (DET)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-DET-01 | Header panel: a band (type label, status/version badges, source or owner, "edited 3h ago" with exact time in the hover) with actions on the right in order primary › secondary › quiet › danger › ☰; below it the title (16px semibold; the breadcrumb ends with the id), the description (capped at 80ch) and one label/value grid of every scalar fact, two pairs per row when wide. | SK Detail pages; POL §5 Detail pages | 2026-10-22 | cm#1476, cm#1492 |
| UI-DET-02 | No stat slabs and no separate notes box; each fact appears once on the page. | POL §5 Detail pages | 2026-10-22 | cm#1476 |
| UI-DET-03 | Fact/metadata grids: labels in a ~20% left column on `bg-band`, semibold 12.5px; values in the wide right column in `text-ink` 14px on `bg-surface`; a label and its value never share weight and colour. | SK Full by default; POL §5 Detail pages | 2026-11-19 | #80 |
| UI-DET-04 | Long text fields (description, body): label above, text fills the container's width in plain ink on surface framed by a tinted band, matched terms and sentences highlighted when the page came from a search. | SK Full by default; POL §5 Detail pages | 2026-11-19 | #80 |
| UI-DET-05 | The fact grid uses the width: 2–4 label/value pairs per row by width, only the label column tinted, no coloured box around the grid; description, notes and tags sit beside the rail on `lg`+, not stacked down the left half. | SK Detail pages; POL §5 Detail pages | 2026-12-07 | #180 |
| UI-DET-06 | Delete is the quiet last action in the header band (or in ☰): a muted `--bad` glyph or ghost button with a hover card, soft delete with an Undo toast; never a filled bright-red button at the foot of the page. | SK Detail pages; POL §5 Detail pages | 2026-12-07 | #180 |
| UI-DET-07 | Every button is `oconeco/button` (`btn(kind, label, key)`: primary/secondary/danger/quiet) with a `<kbd>` hint showing the platform modifier (Ctrl, or ⌘ on Mac; generated by `keymap.js`); no raw browser-blue or literal-colour buttons; a small inline add uses the ghost style or Enter. | SK Detail pages; POL §3, §5 | 2026-12-07 | #180 |
| UI-DET-08 | Main area is a wide column (contents, conversations, jobs) plus a narrow rail (settings, sharing, links, launch actions), about 2/3 : 1/3 on `lg`+, flex-wrap with a min width so they stack on narrow screens. | SK Detail pages; POL §5 Detail pages | 2026-10-22 | cm#1476, cm#1492 |
| UI-DET-09 | An entity that lives in a list may add a `?layout=triage` header toggle: the sibling list is a left column and `j`/`k` move through siblings; the default layout stays wide + rail. | SK Detail pages; POL §5 Detail pages | 2026-10-22 | cm#1476 |
| UI-DET-10 | Action lists are rows, each with a trailing cost tag (free · LLM $ · local LLM · eval), never a wall of buttons; expensive or destructive runs open a native `<dialog>` confirm until undo covers them. | SK Detail pages; POL §5 Detail pages | 2026-10-22 | cm#1476 |
| UI-DET-11 | Links: underline only in running text; nav, breadcrumbs, tables and chips use the accent colour, underlined on hover or focus. | SK Detail pages; POL §5 Detail pages | 2026-10-22 | cm#1476 |
| UI-DET-12 | One `oconeco/composer` (textarea, Markdown preview toggle, Ctrl+Enter submits), opened by one key per kind (`a` answer, `c` comment). | POL §5 Detail pages | 2026-10-22 | cm#1523 |
| UI-DET-13 | Every `hx-*` region has an indicator; `htmx:responseError` shows an inline error with Retry in that region, never a blank swap; error pages keep the app chrome. | SK Detail pages; POL §5 Detail pages | 2026-10-22 | cm#1476 |
| UI-DET-14 | A persistent scope or context chip (in a header) has a visible label or hover card saying what it scopes, and a key to change it. | POL §5 Detail pages | 2026-10-22 | cm#1476 |
| UI-DET-15 | `whitespace-pre*` goes on the text leaf (`<span class="whitespace-pre-wrap" th:text>`), never on a container with child tags; `<pre>` is exempt; a real exception carries `data-allow-pre-children="<reason>"`; checked by `tests/templates`. | SK Detail pages; POL §5 Detail pages | 2026-12-06 | #160 |

## Forms, editing, settings, undo, state pill (FRS)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-FRS-01 | Edit where you read: detail pages and table rows are editable in place and save automatically; edit pages still exist (Create uses the same template) for careful or bulk edits; every user-changeable field shown on a detail page is editable in place. | POL P5 | 2026-10-07 | policy v0.2 |
| UI-FRS-02 | Undo instead of confirm: reversible actions (field edits, soft deletes, bulk tag changes) run immediately and offer Undo; confirmation only for irreversible or outward-facing actions (hard purge, sending email, publishing). | POL P6 | 2026-10-07 | policy v0.2 |
| UI-FRS-03 | No `hx-confirm` dialogs; use undo, or the shared native `<dialog>` where a confirm is truly needed. Deletes are soft where the entity allows it. | SK Detail pages, Thymeleaf | 2026-10-07 | policy v0.2 |
| UI-FRS-04 | One field fragment per field (`ui/field`: label, value, edit control, save-status slot) reused on detail pages, inline row edits and create/edit pages; create and edit share one template; Click, Enter or F2 switches read mode to edit mode in place; the first save of Create switches to the record's URL and autosave. (`oconeco/field` is the shipped form-input/read-mode half.) | SK Detail pages; POL §3, §6 | 2026-10-07 | #136 |
| UI-FRS-05 | Autosave endpoint is `PATCH /x/{id}/field/{field}`, one field per request, through one shared editable-field definition, never a per-controller `when` block. | SK Detail pages; POL §6 | 2026-10-14 | epic cm#1324 |
| UI-FRS-06 | Selects, checkboxes and dates save on change; text fields save on blur, or 800ms after the last keystroke for long text; `hx-sync="this:replace"` stops overlapping saves racing. | POL §6 | 2026-10-14 | epic cm#1324 |
| UI-FRS-07 | Validation fails with 422 and the re-rendered field (message shown); a stale save fails with 409 via `@Version` and the field shows "changed by someone else: theirs / yours", never a silent overwrite. | SK Detail pages; POL §6, §9 | 2026-10-14 | epic cm#1324 |
| UI-FRS-08 | Feedback stays quiet: a per-field status slot (saving… / saved ✓ / error · retry) announced through `aria-live`; toasts only for deletes and bulk actions, and those include Undo. | SK Detail pages; POL §6, Q9 | 2026-10-07 | Q9 |
| UI-FRS-09 | Undo/redo runs off a server-side change ledger `edit_event(entity_type, entity_id, field, old_value, new_value, user_id, group_id, at)`: per user, retention is the larger of the last 50 groups or the last 24 hours (nightly purge), it survives reload, covers field edits, soft deletes and bulk actions (a bulk action is one group), not creates (archive those) or anything outward-facing; undo applies `old_value` only if the field still holds `new_value`. | SK Detail pages; POL §6, Q8 | 2026-10-15 | cm#1326 |
| UI-FRS-10 | Undo never reads or writes a whole-row audit/trigger history table (corpusminder's `searchable_entity_change_history` stays admin-only at `/admin/history`). | SK Detail pages; POL §6 | 2026-10-14 | epic cm#1324 |
| UI-FRS-11 | Deletes and bulk actions show a toast ("Archived 12 concepts · Undo") for 10 seconds; each detail page may show a History panel listing that record's ledger. | POL §6 | 2026-10-14 | epic cm#1324 |
| UI-FRS-12 | A two-state value (Status Enabled/Disabled, Routing opt-in) is ONE clickable pill, never a pill plus a separate Enable/Disable link. | SK Tables 12, State pill; POL §3, §5 | 2026-11-24 | #77 |
| UI-FRS-13 | State pill markup: a real `<button type="button">` wearing the shared `badge` classes; text is the **current** state; `aria-pressed` carries on/off with a constant `aria-label` (the attribute's name); pointer cursor, hover and `:focus-visible` ring; hover card says what the click does; on = `badge-ok`, off = neutral (not `badge-bad`); Space/Enter flips it. | SK State pill; POL §3 | 2026-11-24 | #77 |
| UI-FRS-14 | State pill behaviour: `hx-post` to a flip endpoint, `hx-target="this"`, `hx-swap="outerHTML"`, `hx-disabled-elt="this"`; the response is the whole pill with an `aria-live` status or `HX-Trigger` toast; a reversible flip runs at once with an Undo toast; confirm only a destructive flip, via the shared native `<dialog>`; three or more states are a menu or select, not a pill. | SK State pill; POL §3 | 2026-11-24 | #77 |
| UI-FRS-15 | Form inputs and read-mode fields use the shared `oconeco/field` fragment (`fieldDate` redisplays a rejected value; checkbox groups render-tested). | `oconeco-ui-lib.md`; POL §3 | 2026-12-04 | #136, #138 |

## Long-running job status (JOB)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-JOB-01 | Never show a bare state word for a job that can take more than a few seconds: build a `com.oconeco.ui.job.JobProgress` in the controller and render `oconeco/job-progress :: jobProgress('job-<id>', ${job})`; the poll endpoint returns the same fragment; never hand-write the markup or percent/rate/ETA arithmetic. | SK Long-running job status; POL §5 | 2026-11-28 | #72, sam#713 |
| UI-JOB-02 | Running: `n of N (pct%)` + bar, succeeded/failed/skipped where the backend has them, stage label, elapsed, rate (items/min), ETA, and "last checked HH:mm:ss". | SK Long-running job status; POL §5 | 2026-11-28 | #72 |
| UI-JOB-03 | Stall warning when the count has not moved for 2 minutes (`stallAfter`, per-job override); `lastProgressAt` lives on the job record (when `done` last changed), not on the poll. | SK Long-running job status; POL §5 | 2026-11-28 | #72 |
| UI-JOB-04 | Unknown total: pass `total = null`; show the count with no percent or ETA; never invent a total. | SK Long-running job status; POL §5 | 2026-11-28 | #72 |
| UI-JOB-05 | Finished: duration, outcome counts, error summary if failed (`errorSummary`), a link to the results (`resultsHref`); the terminal render omits `hx-trigger`, so polling stops by itself. | SK Long-running job status; POL §5 | 2026-11-28 | #72 |
| UI-JOB-06 | Poll about every 5 seconds (`pollSeconds`) by the fragment re-fetching itself with `hx-swap="outerHTML"`; do not write your own `hx-trigger`; a job finishing for its starter still raises the `job-finished` toast. | SK Long-running job status; POL §5 | 2026-11-28 | #72 |

## Keyboard (KEY)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-KEY-01 | One registry, `keymap.js` (tinykeys): pages register `(id, scope, keys, label, handler)`; never add a raw `addEventListener('keydown')`; the `?` overlay and the `<kbd>` hints on buttons are generated from the registry; the registry refuses browser-reserved combinations. | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2 |
| UI-KEY-02 | Widget keys are not shortcuts: a listener handling only keys aimed at one control may stay raw, marked on the same line `// keymap-exempt: <why>` (not counted by the lint); a listener acting as a page shortcut (j/k, single letters, Escape for a drawer) is never exempt: register it, or use `keymap.pushLayer` for Escape. | POL §4 | 2026-12-01 | #122, cm#3424 |
| UI-KEY-03 | Bindings are remappable per user, stored server-side; every action has an id, label and default bindings; a Settings → Keyboard page lists them, warns on clashes and refuses keys browsers never hand to a page; a profile (Standard, Vim, Number-row) is suggested from browser + OS. | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2 |
| UI-KEY-04 | The default profile never uses modifier+digit (Ctrl+1–8 switch tabs in Chrome, Alt+1–8 in Firefox on Linux); also avoid Alt+letter (browser menus), Ctrl+L, Ctrl+Q (quits Firefox on Linux) and Ctrl+W/T/N/Tab; single keys, `g`-sequences and Mod+letter are fine. ⚠ C10 | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2, cm#1059 |
| UI-KEY-05 | Single-letter keys never fire while focus is in a text input (the shared typing-target rule also covers `table-expand.js` and `bulk-select-kit.js`). | SK Keyboard; POL §4 | 2026-10-07 | #11, #17 |
| UI-KEY-06 | `/` opens the omnibar on every page (auto mode); never the page's own search box. | SK Keyboard; POL §4, Q4 | 2026-10-07 | Q4 |
| UI-KEY-07 | `Ctrl`+`/` focuses the page's own search box (index/list tables, search pages, pickers with a filter field); a page with none falls back to the omnibar. | SK Keyboard; POL §4, Q4 | 2026-10-07 | Q4 |
| UI-KEY-08 | `?` shows the shortcut overlay for the page (outside inputs); typed as the first character inside the omnibar it switches to Ask; focus moves into the overlay, Tab is trapped, focus is restored on close. | SK Keyboard; POL §4 | 2026-10-07 | Q4, #101 |
| UI-KEY-09 | `Ctrl`+`K` opens the omnibar in Command mode (frozen); in a Heuresis app it reopens the last-used tab. ⚠ C7 | SK Keyboard, Omnibar; POL §4, §7 | 2026-10-07 | Q3, #123 |
| UI-KEY-10 | `Ctrl`+`J` opens the omnibar in Ask mode (Chrome's Downloads key is overridden while the page has focus; verify in Firefox on Linux). | SK Keyboard; POL §4, §7, Q3 | 2026-10-07 | Q3 |
| UI-KEY-11 | `g` then a letter goes to a place (`g h` home, `g s` settings, app-specific targets); each target also appears in the palette. | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2 |
| UI-KEY-12 | `Ctrl`+`Z` / `Ctrl`+`Shift`+`Z` undo/redo the last saved change, only when focus is not in a text field. | SK Keyboard; POL §4 | 2026-10-07 | Q8 |
| UI-KEY-13 | `Esc` closes the topmost layer (popover, then omnibar, then expanded row, then edit mode) and never navigates. | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2 |
| UI-KEY-14 | `Ctrl`+`F` is left to the browser. | SK Keyboard; POL §4, Q5 | 2026-10-07 | Q5 |
| UI-KEY-15 | Table cursor: ↑↓ or `j`/`k` move the row cursor (separate from selection). | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2 |
| UI-KEY-16 | Table `Enter` opens the detail page (the label link), `Ctrl`+`Enter` in a new tab; `o` opens the detail page. | SK Keyboard, Full by default; POL §4, §5 | 2026-12-07 | #180 |
| UI-KEY-17 | Table `e`/`F2` expands the row's inline edit panel (focus on the first field), `Esc` collapses; `x` is documented as the future expand key but today `x` is bulk-select and `e`/F2 toggles. ⚠ C4 | SK Keyboard, Full by default; POL §4, §5 | 2026-11-19 | #80 |
| UI-KEY-18 | `Space` selects the row and `Shift`+`↑↓` extends the selection; a bulk-action bar appears at 1 or more selected rows. ⚠ C4 | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2 |
| UI-KEY-19 | `[` and `]` are previous / next page. ⚠ F3 | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2 |
| UI-KEY-20 | `f` toggles the filter panel (open state remembered per table); `i` shows the hover card for the current row. | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2 |
| UI-KEY-21 | Several tables on one page: `j`/`k` work with nothing focused (first row of the first visible table, or the table whose id is in `data-default-table` on `<main>`); `j` at a last row continues on the next visible table and `k` at a first row goes back; a table opts out with `data-cursor-wrap="stop"`; tables in a folded panel are skipped; Enter, `e` and `o` still need a row focused. | SK Keyboard; POL §4 | 2026-12-06 | #162 |
| UI-KEY-22 | Panel keys (scope `panel`): Shift+J / Shift+K jump to the next / previous panel header, `z` folds or unfolds the panel holding focus; `j` on a header enters that panel's first visible table, and on a **folded** panel's header does nothing; no key sequence starts with the pager's `]`/`[`. | SK Keyboard; POL §4 | 2026-12-06 | #162, #164 |
| UI-KEY-23 | Editing keys: `Tab` / `Shift`+`Tab` save the field you leave and move on, `Ctrl`+`S` saves now (and stops the browser's "save page"), `Ctrl`+`Enter` submits (create page, comment box). | SK Keyboard; POL §4 | 2026-10-07 | policy v0.2 |

## Omnibar (OMN)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-OMN-01 | Heuresis (opt-in with the `heuresis` word in `data-omnibar-features`): the omnibar is a floating, non-modal (`show()`, never `showModal()`), draggable, resizable `<dialog>` with tabs; the header input is a launcher only; clamped to the viewport on every open; `Esc`, × or a click outside closes it and returns focus; it never navigates. | SK Omnibar; POL §7 | 2026-12-01 | #123 |
| UI-OMN-02 | Heuresis tabs: All, Pages & Actions, Content, Records, Web, Ask, Glossary; an app shows only the tabs whose feature word it has (`search`, `jump`, `ask`, `glossary`); Concepts and Chats arrive later. ⚠ C9 | SK Omnibar; POL §7 | 2026-12-05 | #123, #125, #150, #158 |
| UI-OMN-03 | All only lists: the classifier may turn All's list into Search results but never switches to Ask by itself; asking is the Ask tab, `Ctrl`+`J` or the `?` prefix. | SK Omnibar; POL §7 | 2026-12-01 | #123, Q5 |
| UI-OMN-04 | Heuresis keys: `Ctrl`+`K` last tab (All first time), `/` All, `Ctrl`+`J` Ask, `Ctrl`+`Shift`+`F` Content (again toggles web results), `g f/t/q/a/c` Records, `Alt`+`←`/`→` switch tabs, `Tab` moves between controls; prefixes `>` `?` `#` and `=` (Glossary; Enter runs it, typing never does) still work. ⚠ C10 | SK Omnibar; POL §7 | 2026-12-01 | #123, #158 |
| UI-OMN-05 | Dialog position, size and last tab are saved per user, server-side, as `PanelState` fields for panel id `heuresis`, one field per PUT; never `localStorage`; styles in `oconeco/css/heuresis.css` with token colours only. | POL §7 | 2026-12-01 | #123 |
| UI-OMN-06 | The Content tab's "Meaning, not just words" checkbox adds `semantic: true`; sent only on Enter (or when ticked on a query already committed with Enter), never on as-you-type calls (each costs an embedding). | POL §7 | 2026-12-06 | #150, #156 |
| UI-OMN-07 | "Search in" row (All and Records tabs): one toggle per record kind from `GET /api/v1/me/palette-types` (labels from the API), saved whole with `PUT` server-side per person; the `Web` kind is a hand-off (off by default; while on, one last row "Search the web in Discover" opens `/discover?q=`); the palette never calls a web engine; `Alt`+`Down` focuses the row. | POL §7 | 2026-12-07 | #172 |
| UI-OMN-08 | Before Heuresis: one input, three modes (Command ⌘, Search ⌕, Ask ✦) shown by a chip; `/` opens auto mode (the mode follows what you type); `Ctrl`+`K` / `Ctrl`+`J` freeze Command / Ask until dismissed; `>` `?` `#` as first character freeze Command, Ask, Search; `Tab` on the chip cycles and freezes. | SK Omnibar; POL §7 | 2026-10-07 | Q3, Q4 |
| UI-OMN-09 | Search scope follows context (current app, plus the current corpus/forum pills), results grouped by entity type; Ask hands the text plus the page's context to the agent and opens the answer in a side panel, not a new page. ⚠ F8 | POL §7 | 2026-10-07 | policy v0.2 |
| UI-OMN-10 | Auto-mode classifier v1 is browser-side rules (<1ms; prefix wins; question-like or >~7 words → Ask; strong fuzzy match on commands → Command; else Search); learned or hosted classifiers (JEV) are shelved; a future local model sits behind a server-side `QueryIntentClassifier`, never on the keystroke path. | SK Omnibar; POL §7, Q12 | 2026-10-07 | Q12 |
| UI-OMN-11 | When opened empty, the first item is "Resume: <last thing>". | SK Omnibar; POL §7, §8 | 2026-10-07 | Q7 |
| UI-OMN-12 | In corpusminder the omnibar reads the menu registry (#875) and extends the Ctrl+K palette (#876); do not build a second registry. | SK Omnibar | 2026-10-07 | cm#875, cm#876 |
| UI-OMN-13 | Ask hotkey is `Ctrl`+`J`; `Ctrl`+`L` (address bar) and `Ctrl`+`Q` (quits Firefox on Linux) are avoided; `/` then `?` is the always-working fallback. | POL §7 | 2026-10-07 | Q3 |

## Menu registry and Ctrl-K palette (NAV)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-NAV-01 | One registry per app (a Kotlin object like fand-app `NavRegistry`, or a Flyway-seeded table like `nav_entries`) feeds the sidebar and the palette endpoint; never a second hand-written list, a palette seed row for a registry page, or a palette that scrapes the rendered sidebar. | SK Menu entries; POL §8 | 2026-11-08 | #1, #40 |
| UI-NAV-02 | Every entry has a one-line `description` and `keywords` (the words people type: verbs, nouns, abbreviations, old names) plus `paletteLabel` where two labels collide; a test fails on a blank description or keywords; wire format `{id, kind, path, label, description, keywords, section, icon}`. | SK Menu entries; POL §8 | 2026-11-08 | #1, #40 |
| UI-NAV-03 | Roles live in the registry and are read from one viewer object by both surfaces (`visibleEntries(viewer)`); no `sec:authorize` on a nav link; a link is never shown to a role whose URL returns 403; the palette always searches the Complete set. | SK Menu entries; POL §8 | 2026-11-08 | #1, #40 |
| UI-NAV-04 | A new full-page `GET` route (no path variable) is a registry row or a commented allowlist entry in the coverage test (corpusminder `NavEntryCoverageTest` is the model); a second test checks every sidebar link per role appears in the palette payload. | SK Menu entries; POL §8 | 2026-11-08 | #1, #40 |
| UI-NAV-05 | Matching: every typed word must match; label beats keywords beats description (then path); word prefix and substring both count; letters-in-order on the label is a last resort for words of 3+ characters; ties in sidebar order; recent picks float up; empty query shows Resume, recents, then the registry by section. Reference: fand-app `score()`; do not write another. | SK Menu entries; POL §8 | 2026-11-08 | #1, #65 |
| UI-NAV-06 | Page actions: a named job button (Refresh All, Run check now, Suggest refactor) gets a `kind=ACTION` registry row (`parentName`, `route`, `highlight` = the button's stable id, optional `requires`); Ctrl-K lists it under "Actions"; Enter opens `route?ocHighlight=<id>` and `highlight.js` outlines the button; the palette never runs it; per-row, destructive and Save-style buttons never go in; the Focused/Complete control carries `data-oc-nav-complete`. | SK Menu entries; POL §8 | 2026-11-30 | cm#3395, cm#3408, #119 |
| UI-NAV-07 | Each app keeps its own registry until two apps have the same shape; shared now are the wire format and the matcher; extract the entry/viewer types only after SAMlytics and civicstrata move off scraping. | POL §8 | 2026-11-08 | #1 |
| UI-NAV-08 | Ctrl-K is registered through `keymap.js`, never a private `keydown` listener. | SK Menu entries; POL §8 | 2026-11-08 | #1 |

## Colour, themes, type (COL)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-COL-01 | Every colour is a token (CSS variables `--surface`, `--ink`, `--line`, `--accent`, `--ok/--warn/--bad`) mapped to utilities with `@theme inline` in the app's entry CSS; use `bg-surface`, `text-ink`, `bg-accent`, never literal colour classes (`bg-white`, `text-gray-700`, `bg-indigo-600`); the CI lint flags literals. | SK Colour and themes; POL §3 | 2026-10-07 | Q10 |
| UI-COL-02 | A theme is a `[data-theme="…"]` block on `<html>` set from the user's server-side setting, falling back to the app's default theme; the lib does not read `prefers-color-scheme`; daisyUI themes are acceptable if the app adopts daisyUI. | SK Colour and themes; POL §3 | 2026-10-07 | Q10 |
| UI-COL-03 | No `dark:` variant: themes swap tokens and templates never branch on dark mode; opacity modifiers on tokens (`bg-ink/10`) work in Tailwind 4 and silently do nothing in a v3 app. | SK Colour and themes | 2026-11-05 | tailwind-4 |
| UI-COL-04 | One accent per theme, as that theme's `--accent`, shared by buttons, links, focus rings and the selected row; never hard-code it. | SK Colour and themes; POL §3, §12 | 2026-10-15 | accent decision |
| UI-COL-05 | Brand colours and font stacks have one source, `brand/brand.css` (`--brand-green`, `--brand-blue`, `--brand-teal`, `--brand-gold`); never type a logo hex in an app. | POL §3 | 2026-11-08 | #51 |
| UI-COL-06 | When a colour means several things the precedence is app frame identity › action accent › status (`--ok/--warn/--bad`) › category (`--ent-*`, section colours); a lower meaning must stay distinguishable; status always carries a word or glyph; checked by `tests/colour` (data in `palettes.json`). | SK Colour and themes; POL §3, §12 | 2026-11-08 | #53 |
| UI-COL-07 | Gold/amber is mid-tone with dark text, or the highlight on a dark or light frame; never gold text on a light page; every text/fill pair in every theme reaches 4.5:1 (a lib test parses `themes.css`). | SK Colour and themes; POL §3 | 2026-10-31 | L3, #7 |
| UI-COL-08 | Themes live only in `oconeco-ui-lib` (`themes.css`, `OconEcoThemes`, `oconeco/theme-picker`); apps import them and never keep per-app token blocks; three supported themes per app plus two shared experimental ones. | SK Colour and themes; POL §3 | 2026-11-08 | #7, #58 |
| UI-COL-09 | Type scale is 11 (labels, meta) / 12.5 (tables) / 14 (body) / 16 (section heads) / 20 (page title); nothing larger on working pages. | SK Colour and themes; POL §3 | 2026-10-07 | policy v0.2 |
| UI-COL-10 | Reading mode (public site, forum pages, briefs, PDFs, About pages) uses its own type, measure and spacing scale (`reading-mode.md`); the working-page cap does not apply. | SK Colour and themes; POL §3 | 2026-11-08 | #35 |
| UI-COL-11 | Native `<dialog>` and the HTML `popover` attribute for modals, menus and hover cards; Tippy only where precise positioning is needed; no Alpine. | SK Colour and themes; POL §3 | 2026-10-07 | policy v0.2 |

## Word clouds (VIZ)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-VIZ-01 | Compact chip clouds use three sizes by rank (thirds by rank, not count value; equal counts share a tier): 12, 15, 19 px (`tiers: [12, 15, 19]`); the smallest stays at 12px. `tiers: false` opts out (continuous 12–26px). | POL §5 Word cloud sizing | 2026-12-07 | #168 |
| UI-VIZ-02 | Inside each tier, split by rank again: bottom third muted ink (`--ink-muted`, never 50% opacity), middle regular, top third semibold; 9+ words show 9 distinct looks; fewer than 3 words still render. | POL §5 Word cloud sizing | 2026-12-07 | #168 |
| UI-VIZ-03 | The full-size `view: 'cloud'` keeps the continuous square-root scale (11–33px, top quarter semibold); words use the theme accent (`--oc-cloud-fill`); count and bottom step use `--ink-muted`, both ≥4.5:1 on every theme. | POL §5 Word cloud sizing | 2026-12-07 | #168 |
| UI-VIZ-04 | The tooltip always reads `text (count)`; `showCount: true` adds a small muted count after each chip, opt-in. | POL §5 Word cloud sizing | 2026-12-07 | #168 |

## Mobile (MOB)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-MOB-01 | Mobile is a separate, small set of views later (status, nudges, approvals, read-only detail); every other page only has to not break on a phone, meaning the eight rules below. | SK intro; POL P1, Q11 | 2026-11-28 | #74 |
| UI-MOB-02 | Viewport meta on every layout: `width=device-width, initial-scale=1`; no `maximum-scale` or `user-scalable=no`. | POL P1 baseline 1 | 2026-11-28 | #74 |
| UI-MOB-03 | No page-level horizontal scroll at 390px; wide content scrolls inside its own container (`overflow-x-auto` on tables, code, charts, maps). | POL P1 baseline 2 | 2026-11-28 | #74 |
| UI-MOB-04 | Below `lg` (1024px) the left sidebar is an off-canvas drawer: a header menu button, a backdrop, closing on Esc, backdrop tap and after navigating; Ctrl-K still opens the palette full-width. | POL P1 baseline 3 | 2026-11-28 | #74 |
| UI-MOB-05 | Tables keep the dense desktop layout; on narrow screens wrap in a horizontal scroller with a sticky first (name) column; no card views for every list in Phase A. | POL P1 baseline 4 | 2026-11-28 | #74 |
| UI-MOB-06 | Touch: primary actions and nav links get a ≥44×44px hit area on `pointer: coarse` (padding only); no action is reachable only by hover. | POL P1 baseline 5 | 2026-11-28 | #74 |
| UI-MOB-07 | Forms: inputs ≥16px font on mobile; multi-column forms collapse to one column below `md`. | POL P1 baseline 6 | 2026-11-28 | #74 |
| UI-MOB-08 | Modals and dialogs fit within `100dvh` and scroll internally. | POL P1 baseline 7 | 2026-11-28 | #74 |
| UI-MOB-09 | The right detail panel stacks below the main content, or opens as a sheet, below `lg`. | POL P1 baseline 8 | 2026-11-28 | #74 |
| UI-MOB-10 | The `tests/mobile` Playwright check (390×844 and 768×1024) automates rules 1, 2, 3, 5, 6; rules 4, 7, 8 are on the manual checklist; each app runs it on its ten busiest pages. | POL P1 | 2026-11-28 | #74 |

## Browsers (BRW)

No browser-support rule exists yet; the only browser-specific rules are the keyboard collisions in UI-KEY-04. A supported-browsers line (recent Firefox and Chrome) is part of in-flight oconeco-ui#194 (see review finding F4); when it lands it becomes `UI-BRW-01`.

## Templates, HTMX, Kotlin, tooling (TPL)

| Id | Rule | Where | Date | From |
|---|---|---|---|---|
| UI-TPL-01 | Tailwind 4 is the standard for every app: config in CSS (`@theme inline`, `@source`), no `tailwind.config.js`, no `@tailwind` directives, no `flex-shrink-*`, no `bg-opacity-*`; corpusminder and fand-app upgrade in place as planned projects; do not hand-convert a page to v4 inside an unrelated issue. | SK Where each app stands; POL §10, §12 | 2026-11-05 | tailwind-4, PR #9 F5 |
| UI-TPL-02 | SAMlytics, civicstrata and spring-search-tempo move from Bootstrap 5 straight to Tailwind 4 with the default palette removed (`@theme { --color-*: initial; }`); until then apply the behavioural rules with existing CSS and add no new Bootstrap-only widgets. | SK Where each app stands; POL §10 | 2026-11-05 | tailwind-4 |
| UI-TPL-03 | Templates get view models (Kotlin data classes or projections), never JPA entities. | SK Thymeleaf; POL §9 | 2026-10-07 | policy v0.2 |
| UI-TPL-04 | Page and partials share one file: an HTMX endpoint returns a named fragment of its own page (`"concepts/list :: rows"`). | SK Thymeleaf; POL §9 | 2026-10-07 | policy v0.2 |
| UI-TPL-05 | Use htmx-spring-boot (`@HxRequest`, `HtmxResponse`); with `hx-boost` return a fragment only when `HX-Request` is set and `HX-Boosted` isn't; for an in-place table also require `HX-History-Restore-Request` absent and send `Vary` on all three (`TableFragmentRequest.wantsFragment`). | SK Thymeleaf; POL §9 | 2026-11-07 | #16, #21 |
| UI-TPL-06 | Trailing slashes: `/x/` 308-redirects to `/x` via `TrailingSlashConfig` (`UrlHandlerFilter`, ahead of Spring Security, query kept); the slash-free URL is canonical; never declare a route ending in `/`; never rewrite the path in place. | SK Thymeleaf; POL §9 | 2026-10-22 | trailing slashes |
| UI-TPL-07 | HTMX 2, vendored (no CDN script tags); all JS initialises in `htmx.onLoad(el => …)` scoped to the swapped element; no inline `<script>` (use modules). | SK Thymeleaf; POL §9 | 2026-10-07 | policy v0.2 |
| UI-TPL-08 | Server-to-client events go in `HX-Trigger` (`entitySaved`, `toast`); validation errors return 422 with the re-rendered fragment. | SK Thymeleaf; POL §9 | 2026-10-07 | policy v0.2 |
| UI-TPL-09 | Use `hx-indicator` on the loading region (not a page-wide spinner) and `hx-disabled-elt` on submit; after a swap `autofocus` the intended element; status text goes in `aria-live`. | SK Thymeleaf; POL §9 | 2026-10-07 | policy v0.2 |
| UI-TPL-10 | Click feedback is global: the layout loads `oconeco/js/click-feedback.js` and `oconeco/css/click-feedback.css`, which put a top progress bar and a busy state (`aria-busy`, `htmx-request`) on every same-origin link click, form submit and htmx request after 150ms; never add a per-link `onclick` or per-button `hx-indicator` for this; opt out with `data-no-progress` (polls with `every` are skipped). | SK Thymeleaf | 2026-12-08 | #189 |
| UI-TPL-11 | Each app has an `/admin/ui-kit` page rendering every component in every state (the state pill: on, off, busy, destructive-confirm); copy markup from it and render-test it. | SK Thymeleaf; POL §9 | 2026-10-07 | policy v0.2 |
| UI-TPL-12 | A CI grep lint flags a raw `<table>` outside `oconeco/table`, `hx-confirm`, inline `<script>`, `p-6` in templates, literal colour classes, stray `keydown` listeners and CDN script tags. | SK Thymeleaf; POL §9 | 2026-10-07 | policy v0.2 |
| UI-TPL-13 | Keyboard flows get a browser test per component (table cursor, inline edit, undo) so P4 does not regress quietly. ⚠ C11 | POL §9 | 2026-10-07 | policy v0.2 |
| UI-TPL-14 | Model-driven components: `TableModel`, `FieldModel`, `PanelModel` are built in Kotlin and rendered by one fragment each; pages compose components rather than writing markup. | SK Tables (target shape); POL §5, §9 | 2026-10-07 | policy v0.2 |
