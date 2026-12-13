# Panels open at their optimal height (oconeco-ui#194)

Status: decided and on by default (2026-12-12, oconeco-ui#272; Q1 and Q2 closed).

## What was asked

A panel should open at the height that suits its content, never taller than 95% of the window. A
table or tree should aim for about 90% of the space below its top. On the forum Content card
(corpusminder `/forums/1052`, 25 rows) the whole card grew a scrollbar instead of the table.
A height the person drags or has saved always wins. Supported browsers: recent Firefox and Chrome.

## Approaches compared

| | Fit the panel (JS sets a max height) | Fit the page size (pick rows per page) | Pure CSS (`max-height: calc(100dvh - ...)`) |
|---|---|---|---|
| How | On load, resize, unfold and htmx swap, `panel.js` sets the body's `max-height` from the window height and the panel's top edge. Content shorter than the cap keeps its natural height. | Measure one row, choose rows per page so a page fits. | `max-height: 95dvh` on the section. |
| Pros | Works for any content, text included. Works with any page size: 50 rows on a 13-row window just scrolls inside. Needs no server round trip. Reuses the flex body from #181. | A page never scrolls inside. | No script, no flash. |
| Cons | A few lines of JS; needs one measurement per fit. | Fights the viewer's own page-size pick (#193). Changes the query, so URLs and caches change with the window. Does nothing for non-table panels. | The CSS cannot know the panel's top edge or the band height, so it can only do the 95% cap, not "90% of the space below". Cannot subtract a pinned header unless every app exports its height. |
| Edge cases | Handled, see below. | A resize needs a reload or a refetch. | Several tables on one page all get the same cap. |

**Recommendation: fit the panel (what the prototype does).** It is the only approach that honours
the operator's wording: the page size stays the person's choice, and the table scrolls inside when
it has more rows than fit.

## How it behaves

- **On by default (oconeco-ui#272):** `oconeco/panel` (`panel`, `panelx`, …, `panelhelp`) passes
  `fit = true` to `panelfit`, putting `data-fit-viewport="true"` on the `<section>`, and applies
  `resize-y overflow-auto` on `[data-panel-body]` unless `bodyClass` passes `resize-none` (for fixed
  fact blocks or one-line forms such as `oconeco/filters`). Callers opt out of viewport-fit with
  `oconeco/panel :: panelfit(..., false)` (or `data-fit-viewport="false"`). Hardcoded small
  `boundedHeight(N)` caps (such as `28rem`) on main tables are discouraged in favor of `panelfit` +
  `resize-y`.
- **Every fitted panel:** inline `max-height` on the body = 95% of (window height minus pinned
  header) minus the band. Short content stays at its natural height, so no blank space.
  Long content scrolls inside the body.
- **Primary table or tree** (the first fitted panel holding a `data-fill` table): also at most 90%
  of (window height minus its top edge) minus the band and an 8px gap. Rows scroll inside, header
  and pager stay in view. Later tables on the page get the 95% cap only.
- **Viewer wins:** a saved height (rendered as an inline height) turns the fit off for that panel;
  so does a drag that changes the height. The drag may exceed the cap (it can still not exceed the
  content). The automatic height is never sent to the prefs URL.
- **No layout jump:** the fit runs in the next animation frame after the script binds, before first
  paint for server-rendered panels. A panel inside a folded panel is fitted when it unfolds.
- **Below `lg` and on phones:** the same caps apply; nothing in them depends on width. Tables keep
  their horizontal scroller from the mobile baseline.
- **Pinned header:** read from `[data-pinned-header]` or the `--oc-header-h` custom property;
  zero when neither exists (today no app marks one).
- No `localStorage`.

## Tested

`tests/js/specs/fit-viewport.spec.js` at 1280x800 and 1920x1080, in Chrome and Firefox: long text
stops at 95% and scrolls inside; short text keeps its natural height; the primary table sits
between 80% and 90% of the space below its top with its rows scrolling inside and its pager in view;
a second table gets the 95% cap only; a saved height wins; a dragged height wins past the cap and is
saved once; a window resize refits. Screenshots: `docs/evidence/iss-194/`.

## Findings

- The lib has no `/admin/ui-kit` page (each app hosts its own), so the demo is the test fixture
  `tests/js/fixtures/fit-viewport.html`, as the earlier panel features did. Adding the panel to
  each app's ui-kit is part of adoption.
- The forum Content card scrollbar in the 2026-12-10 comment may already be fixed by the flex body
  and `data-fill` tables from #181 (corpusminder-spring#4128, not yet deployed). Re-check it after
  that lands; this feature adds the window-based height on top.

## Decisions (2026-12-12, oconeco-ui#272; prompted by corpusminder `/corpora/61?content_view=table`)

- **Q1. On by default? — Decided 2026-12-12: Yes (closed).** `panelfit` (`data-fit-viewport="true"`)
  and vertical resize (`resize-y`) are both ON by default on `oconeco/panel` so a parent card holding
  a 20-row table opens tall enough to show the full table and card controls without cramped internal
  scrolling when the viewport allows (up to 90–95% of viewport; viewer vertical drag-resize always
  wins and persists server-side in `PanelState.heightPx`). Fixed fact blocks and one-line forms opt
  out via `resize-none` in `bodyClass` (and `panelfit(..., false)` when viewport-fit is unwanted).
  Hardcoded small `boundedHeight(N)` values (such as `28rem`) on main tables are discouraged in favor
  of `panelfit` + `resize-y`.
- **Q2. Default page size 10 or 20? — Decided 2026-12-12: 20 for main tables, 10 for side-card /
  right-rail tables (closed).** Main tables (index/list pages and main-column detail cards) default
  to **20 items/page** (`PageSizePolicy.DEFAULT`); side-card / right-rail tables (`oconeco/mini-table`
  and supporting-rail tables) default to **10 items/page** (`PageSizePolicy.RAIL_DEFAULT`).
- **Q3. Pinned header (open):** no app marks one yet. Recommend each app sets `--oc-header-h` on
  `<html>` if its header is fixed. Default if silent: treated as 0.
