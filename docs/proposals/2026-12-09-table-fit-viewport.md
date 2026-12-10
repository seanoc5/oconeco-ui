# Panels open at their optimal height (oconeco-ui#194)

Status: prototype shipped, opt-in. Decision needed on the open questions at the end.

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

## How the prototype behaves

- Opt-in: `oconeco/panel :: panelfit(..., true)` puts `data-fit-viewport` on the section. Existing
  callers are unchanged (`panelhelp` is `panelfit` with `false`).
- **Every opted-in panel:** inline `max-height` on the body = 95% of (window height minus pinned
  header) minus the band. Short content stays at its natural height, so no blank space.
  Long content scrolls inside the body.
- **Primary table or tree** (the first opted-in panel holding a `data-fill` table): also at most 90%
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

## Open questions for the operator

- **Q1. On by default?** Recommend: not yet. Try `panelfit` on the forum Content card first, then flip
  the default for every panel. Default if silent: stays opt-in.
- **Q2. Default page size 10 or 20?** The comment says to pick one. Recommend 20 (fills a 1080p
  window with the 90% rule; 10 would leave the table short). Default if silent: unchanged here;
  page size is #193's setting.
- **Q3. Pinned header:** no app marks one yet. Recommend each app sets `--oc-header-h` on `<html>`
  if its header is fixed. Default if silent: treated as 0.
