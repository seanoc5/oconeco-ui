# Cause-first differences view: causes, then samples and evidence, then every cell — 2026-12-04

**Status: proposal, four open decisions for Sean in section 9. Not policy.** Answers oconeco-ui#145. fand-app's stage pages adopt it first; any OconEco app that compares two versions of a set of numbers can reuse it.

**Source facts, read on 2026-12-04:**

- fand-etl#3504 (https://github.com/seanoc5/fand-etl/issues/3504) measured on 2026-11-30: 233,515 stage-1 cells come from 11 fix methods; the biggest is 42.6% of cells, the top 3 are 85.2%, the top 5 are 99.4%. A cell-by-cell table buries that.
- fand-app already groups fixes by method: `StageBundleService.bundles()` does `GROUP BY o.stage, o.method` over `etl.stage_overlay`; the page is `stages/bundle.html` (status banner, "At a glance", changed-cells table); the cells API is `StageBundleCellsApiController` (`place`, `construct`, `sort`, `dir`, `page`, `size`).
- fand-app's per-cell judge is `PublishedParityClassifier` (fand-app#1722, closed): each pinned cell is **match**, **accepted** (listed in fand-etl's `etl.accepted_divergence` with a ruling), **missing** (the pin has a value, fand-app has none) or **unexplained**. Only unexplained and missing fail.
- **Split applied (operator comment on oconeco-ui#145, 2026-12-04T22:00:17Z, supersedes the issue body's data contract):** fand-etl supplies only the cause registry and per-cell cause membership. Ranking, shares, sample selection, the unexplained remainder and all three drill levels are fand-app's.

**The reader's three questions, in order:** what are the reasons? show me a few examples and the evidence; show me all of them. One screen per question, and each screen answers only its own.

**Screenshots:** none. `tests/screens/ux-shots.js` needs the ux-bot credentials file, which this worker does not have, and the pages do not exist yet. The wireframes in section 3 are the only pictures.

## 1. Who owns what

| Piece | Owner | Why |
|---|---|---|
| Cause registry: id, one plain sentence, class, stage, ruling and evidence links, and which fix method / accepted reason code / check id belongs to each cause | fand-etl (#3504 A1) | It is the domain knowledge; the UI never invents a cause |
| Per-cell membership: cause, construct, place, year, metric, John's value, new value (one cell may carry several causes) | fand-etl (#3504 A3) | Same: which rule moved a cell is pipeline knowledge |
| Is this cell a difference at all (match / accepted / unexplained / missing) | fand-app, `PublishedParityClassifier` (unchanged) | It already judges every cell and already fails the build |
| Counts per cause (cells, places, year range), share, ranking | fand-app | Computed from membership, so they always agree with the cells the reader can open |
| The unexplained remainder | fand-app | It is the complement: differing cells with no cause |
| Status (approved, pending, rejected) | fand-app, `BundleDecision` | Decisions are recorded in fand-app today |
| Sample cells, all three levels, CSV | fand-app | Presentation |
| Class chip, share bar, coverage strip | this repo, `oconeco/cause` (built, section 7) | Display only, reusable |

Two invariants the build must keep:

1. **A cause never rescues a missing cell.** Missing stays its own failing count, exactly as #1722 decided ("a vanished value is not a ruling"). The registry only names differences the classifier already found.
2. **The unexplained row is always present, even at 0 cells.** "0 unexplained" is a claim the reader should be able to see, not infer from absence.

## 2. Rules every screen here keeps

1. **Cause first.** The cause statement is the row's primary field (policy: primary field first, no id column). The cause id goes in the hover card.
2. **One sentence, verbatim.** The statement comes from fand-etl and is shown escaped, never reworded. The one wording fand-app owns is the unexplained row: "Differences with no named cause yet."
3. **Numbers are the reader's units.** "cells" (one value of one place, year and line), "places" (economies). Never "records" or "rows" for cells.
4. **Class is glyph plus word, never colour alone.** Three explained classes are neutral and differ by glyph and outline; only unexplained takes the warn tone.
5. **Every level says what is behind the next.** "8 of 99,431 cells" on level 2, with the link to all of them beside it. No silent "first N" (policy section 5 calls that duct tape).
6. **State lives in the URL** at every level (`page`, `size`, `sort`, filters), so a reload or a pasted link shows the same rows.
7. Empty, error and warning lines follow `2026-12-02-workspace-empty-error-states.md` (`oconeco/empty :: empty` and `:: notice`).

## 3. The three levels (wireframes, wording is mock)

Only the **cell counts** of the five named fixes in the level 1 mock are the real 2026-11-30 stage-1 measurement. Every other figure (places, years, statements, the "Unexplained" row, the level 2 values and the ruling reference) is **illustrative**: fand-app cannot compute them until the registry and membership exist.

### 3.1 Level 1, the cause list (A1) — `/stages/causes`

```
Differences from John's published numbers, by cause
233,515 of 234,715 cells explained (99.5%), 1,200 unexplained.   [bar: ████████████████▌]
! 14 pinned cells have no value in fand-app (they fail the check; not counted above). View
Filters (0)   Search causes [          ]                                   Table settings

  Cause                                         Class        Stage  Status    Cells   Places  Years      Share
> Units were printed in dollars; convert...     [= Consist.] 1      Approved  99,431  204     1990-2022  [██▌   ] 42.4%
> John's country page differs from his sheet... [= Consist.] 1      Approved  71,342  203     2000-2022  [█▌    ] 30.4%
> ACS percent and count columns were flipped... [v Decision] 1      Pending   28,227  3,141   2015-2022  [▌     ] 12.0%
> John's floor rule: values below 3 forced...   [v Decision] 1      Pending   27,086  190     1990-2022  [▌     ] 11.5%
> Hydropower cost used a zero price...          [v Decision] 1      Rejected   5,920  96      2005-2022  [▏     ]  2.5%
> ...6 more causes
> Differences with no named cause yet.          [? Unexpl.]  0      -           1,200  88      1998-2021  [▏     ]  0.5%
Showing 1-12 of 12 causes
```

- **Ranked by cells, descending** (the default `sort=cells,desc`). Unexplained sits **in its natural rank** with the warn chip, and the strip above links to it (decision D4). It is never dropped, never paged away: the table's own count says "12 causes".
- **Headline strip** is `oconeco/cause :: coverage(explained, unexplained)`: the share explained vs unexplained in one bar and one sentence. Cells counted once, however many causes touch them (D1).
- **Columns** (8, so the item count shows at the top on xl+): Cause (primary, one line, truncated; hover card: id, full sentence, ruling, evidence links, the balance-sheet lines it touches), Class (`classChip`), Stage, Status, Cells, Places, Years, Share (`shareBar`). Numbers right-aligned `tabular-nums`.
- **Status** is Approved, Pending (also "questioned") or Rejected from `BundleDecision` for fix causes; "-" for accepted and unexplained causes (they have a ruling or nothing to rule on). Glyph and word, neutral colours, as on the bundle page today.
- **Row click** expands to a 3-5 line summary (full sentence, the top three places, the ruling) and the label link opens level 2. Keys: the standard table keys.
- **Filters** (collapsed): class (4 chips), stage, status. Search matches the statement and cause id.
- **Missing cells** are a one-line `notice` above the table, not a row: a missing cell is not a difference in value, it is a failed check. It links to the existing published-parity page filtered to missing.
- **A cause spans constructs (A4):** one row per cause, not per cause and construct. The construct count is in the hover card; the per-line split is on level 2.

### 3.2 Level 2, one cause (A2) — `/stages/causes/{id}`

```
< Differences by cause
[= Consistency]  Units were printed in dollars; convert to millions of dollars.        Stage 1  Approved
Facts:  99,431 cells | 204 places | 1990-2022 | 42.4% of differing cells | typically 0.0% different (largest 0.1%)
Evidence   Ruling: fand-etl#NNNN   Registry entry   Source: (link)        [Open approval page]
Balance-sheet lines (2): produced assets 61,200 cells, 204 places | ... 38,231 cells, 198 places   (each links to level 3, filtered)

Examples: 8 of 99,431 cells                                                   [Show all 99,431 cells]
  Place        Year  Line               John's value  New value  Difference    %
  Luxembourg   2019  Produced Assets    123,400,000   123.4      -123,276,600  -99.9%
  ...
```

- **Header panel** (policy detail layout): type label "Cause", class chip, status, stage; then the one sentence as the title; then one label/value grid of every scalar fact (cells, places, years, share, typical and largest movement, which `StageBundleService.movement` already computes).
- **Evidence panel:** the ruling and evidence links from the registry, as links (never bare ids). For a fix with a bundle, a link to the existing approval page (D2). A cause with no ruling and no links says "No ruling or evidence recorded yet." (`empty`), because that is itself information.
- **Lines panel** only when the cause touches more than one balance-sheet line: a small table (line, cells, places), each row a link to level 3 with `construct=` set. With one line it is omitted, not shown with a single row.
- **Examples** are a deliberate selection, not a first-N: **8 cells** chosen by fand-app, deterministically: the 5 largest absolute percent moves, then up to 3 "typical" cells (nearest to the median move, each at a different place). Ties break by place code, year, line. A cell with several causes appears here under each cause it carries. Columns: place (primary, links to the place page, below), year, line, John's value, new value, difference, difference %. The title states "8 of N cells" and the all-cells link sits beside it (rule 5).
- **No chart in v1 (D3).** The movement sentence ("typically 2.0% different, largest 90%; 1 up, 1 down") already says what a histogram would, in the units people read. A small distribution chart is added only if reviewers ask for it, and then must follow the dataviz rules (tokens, a table alternative, accessible).
- **A cell with several causes (A4):** every example row and level 3 row shows an "also N" chip when the same cell belongs to other causes; its hover card lists them as links to their level 2 pages. The cell is never hidden from either cause.

### 3.3 Level 3, every affected cell (A3) — `/stages/causes/{id}/cells`

A real index table (`oconeco/table`), under the index-list rules. Layout: breadcrumb "Differences by cause > Units were printed in dollars... > All cells".

| Aspect | Rule |
|---|---|
| Columns | Place (primary; name, the leading type glyph expands the row, the label links to the place page), Year, Line, John's value, New value, Difference, Difference %, Also (other causes). Unit goes in the header hover card, as on the bundle page. |
| Sort | `sort=field,dir` through `Pageable`. Default: absolute percent change descending (the cells API's existing `DEFAULT_CELL_SORT`). |
| Paging | `page`, `size`; default 20; 10/20/50/100/200, plus 500/1000 for POWER_USER and up, clamped server-side. Pager top and bottom; filtered item count at the bottom ("0 items" when empty), at the top on xl+ (8 columns). |
| Filters | In a collapsed panel with count ("Filters (2)"): **place** (text, matches code or country name, debounced 300 ms; same as the cells API's `place`), **year** (from and to; two number inputs), **construct** (chips, since a cause has few lines). All three in the URL with `hx-push-url`. |
| Empty | Filters active: "No cells match 'Lux' in 2019." with Clear filter (`empty` EH). No filter and no cells: "This cause has no cells." (cannot normally happen: a cause with 0 cells is hidden from level 1 except unexplained). |
| Hidden lines | Constructs hidden from the viewer's role (`ConstructVisibility`) are left out of rows and counts, as the cells API does now. |
| CSV | A "Download CSV" button in the header, a page action (policy section 8): registry row `kind=ACTION`, `parentName` this page, stable button id for `highlight.js`. It sends **every row matching the current filters, not just the visible page**, in the table's current sort, streamed (`Content-Disposition: attachment; filename="cause-<id>-cells.csv"`). Columns: cause id, stage, place code, place name, year, line code, line name, unit, John's value, new value, difference, difference %. UTF-8, numbers unformatted (no thousands commas), same role hiding as the table. It is read-only and free, so no cost tag and no confirm. |
| Mobile | 8 columns scroll inside the table's own container with a sticky first column (mobile baseline rule 4). |

### 3.4 Linking to the place page (A4)

- **Cause to place:** every place name on level 2 and 3 links to `/stages/place/{code}#cause-{id}`.
- **Place to cause:** `PlaceBundle` groups on the place page already carry the fix's reason; the proposal adds an element id `cause-{id}` to each group (so the link above lands on it), and the group heading becomes a link to the cause's level 2 page with the class chip beside it. A place page then reads as "which causes touch this place", the mirror of level 3's "which places a cause touches".
- A place whose cells carry no cause shows the unexplained chip on those cells and links nowhere (there is no page to link to).

## 4. How the pieces compose (nothing new except the display bits)

| Need | Fragment | Status |
|---|---|---|
| Level 1 and 3 tables, sort, pager, filters, count | `oconeco/table :: table` | exists |
| Level 2 examples | `oconeco/mini-table` (fixed rows, no pager, selection stated in the panel title) | exists |
| Panels (header, evidence, lines) | `oconeco/panel` | exists |
| Empty / warning / error lines | `oconeco/empty :: empty` / `:: notice` | exists (#134) |
| Hover cards, state | `oconeco/hover-card` | exists |
| **Class chip, share bar, coverage strip** | `oconeco/cause :: classChip`, `shareBar`, `coverage` | **new, built in this PR** |

All three levels are server-rendered Thymeleaf with HTMX fragments, like every other table page. fand-app is on Tailwind 3 plus daisyUI and "adopts the shared layer after corpusminder" (skill note); the adoption issue says so and does not require the Tailwind 4 move first (the new CSS is plain tokens-with-fallbacks).

## 5. States (all levels)

| ID | When | Message | Action | Fragment |
|---|---|---|---|---|
| C1 | fand-etl has not published the registry (no table, or empty) | "Causes are not published yet. Showing fixes by method instead." (and the page falls back to today's bundle list) | Open stage fixes | N-warn + EA |
| C2 | Registry read failed | "Could not load the causes." | Retry | N-error |
| C3 | Cause exists but membership is not published | "The cell list for this cause is not published yet." Level 2 header and evidence still render; examples and level 3 are replaced by this line | none | N-warn |
| C4 | An accepted cell has no registry cause (reason code unmapped) | the cell counts under a row named by its reason code, flagged "No registry entry" | none | warn chip text, counted as explained (it has a ruling) |
| C5 | Unexplained is 0 | row stays: "Differences with no named cause yet." with 0 cells; strip says "0 unexplained" | none | none |
| C6 | Level 3 filters match nothing | "No cells match 'Lux' in 2019." | Clear filter | EH |
| C7 | Missing cells exist | notice above level 1 (section 3.1) | View | N-warn |
| C8 | CSV request fails | inline "Could not prepare the file." next to the button | Retry | N-error |

## 6. Multi-cause cells and the numbers that must add up (decision D1)

Fand-etl's membership allows one cell to carry several causes. Two honest ways to count; the screen must pick one and say so.

- **Membership counting (recommended):** a cause's "Cells" is the number of cells it touches. Share = cells of the cause / distinct differing cells. Shares can sum past 100% when cells overlap; the strip counts each cell once; a one-line footnote under level 1 ("12,041 cells have more than one cause, so shares add to more than 100%") appears only when the overlap is above 0. Every level 3 list then has exactly the "Cells" count on level 1.
- **Primary-cause counting:** each cell is assigned its one primary cause (by a fixed precedence), so shares sum to exactly 100%. Tidier, but level 3 for a secondary cause would show fewer cells than the cause "touches", and the precedence rule is one more thing to explain and keep stable.

## 7. What this PR builds in `oconeco-ui-lib`

`templates/oconeco/cause.html` with three display-only fragments, `static/oconeco/css/cause.css` (tokens with fallbacks, forced-colors rules), `CauseFragmentTest` (9 tests: every class has glyph and word, unknown class renders nothing, share text and bar width, tiny share prints "<0.1%", unexplained gets the warn fill, null share is "-", coverage keeps "0 unexplained", never rounds up to 100.0% with unexplained cells, and handles zero total; a zero share has no sliver), and an entry in `docs/oconeco-ui-lib.md`.

- `classChip(cls)`: consistency (two bars) / decision (fork) / accepted (check) / unexplained (question mark, warn tone); outline solid / dashed / dotted / solid, so the three neutral classes differ by shape as well as word.
- `shareBar(share, cls)`: share as a fraction; prints "42.6%" and a 4rem bar; under 0.1% prints "<0.1%" with a 1px minimum bar.
- `coverage(explained, unexplained)`: stacked bar plus the sentence; the bar is `aria-hidden`, the sentence is the accessible value.

**Not built here:** the pages, the nav registry rows, the CSV endpoint and the sample selection. They need fand-app and the registry; they are in the adoption issue.

**Reuse caveat:** the four class names are fand-app's vocabulary (fand-etl#3497 locked stage definitions). `shareBar` and `coverage` are generic; `classChip` is fixed to those four. If a second app needs other classes, generalise then (pass a map), not before.

## 8. fand-app adoption (filed as a separate issue)

Order: (1) read the registry and membership through a service with fallback C1/C3; (2) level 2 and 3 on the cells API's existing filters, adding `year` and the cause id; (3) level 1 with `coverage`; (4) place page anchors and links; (5) CSV and its nav ACTION row; (6) tests: a medium-tier test seeds a small registry and membership and asserts ranking, shares, the unexplained remainder at 0 and above 0, that a missing cell is never explained, and that CSV rows equal the filtered total.

## 9. Open decisions for Sean

**D1. How a cell with several causes is counted.**

| Option | Pro | Con |
|---|---|---|
| A. Membership counting (section 6) | Level 3 count always equals level 1 count; no precedence rule | Shares can sum past 100%; needs a footnote when cells overlap |
| B. Primary cause per cell | Shares sum to 100% | Secondary causes show fewer cells than they touch; precedence to define and keep stable |

✅ Recommend A — honest and simple to verify. Default if silent: A.

**D2. Level 2 versus today's bundle page (`/stages/bundles/{stage}/{method}`).**

| Option | Pro | Con |
|---|---|---|
| A. New cause page is level 2; the bundle page stays the approval page, linked from it | Smallest change; approval flow untouched | Two pages describe one fix |
| B. Merge: the bundle page becomes level 2 for fix causes and the approval form moves into it; bundle URLs redirect | One page per cause | Larger change in a page that has approval tests; a cause with several methods needs a combined approval story |

✅ Recommend A for the first adoption, revisit B once the cause page exists. Default if silent: A.

**D3. A chart on level 2.** Recommend none in v1 (movement sentence says it). Default if silent: none.

**D4. Where the unexplained row sits on level 1.**

| Option | Pro | Con |
|---|---|---|
| A. In its natural rank, warn chip, linked from the strip | The ranking stays honest; a 0.5% row is not shouted at | A large unexplained share is found by the strip, not by position |
| B. Pinned to the top | Impossible to miss | At 0.5% it is noise above the 42% cause; breaks "ranked by cells" |

✅ Recommend A — the strip above already shouts when it matters. Default if silent: A.

## 10. Follow-ups outside this PR

- **fand-etl#3504 asks for more than the split now needs.** Its A2 view (`etl.difference_by_cause` with cells, economies, year range, share and sample cells) and the "report coverage" half of A4 duplicate what fand-app computes under the 2026-12-04 split. Narrowing it saves fand-etl work; that is the operator's call, not this PR's.
- `table.error` has no role or Retry and `mini-table` has no error state (already noted in the empty-states proposal); levels 1 and 3 hit this on a failed read.
