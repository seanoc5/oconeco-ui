# Pass 2: CorpusMinder Delta & Misalignment Deep Dive (Claude Opus)

**CorpusMinder looks better than it did on December 9, but its structure has barely moved.** Colours, links and a few flagship workspaces improved. Page skeletons, side columns, filter forms and tabs are still mostly hand-built.

**Why it is stuck**
- The shared library has no collapsible side column and no simple way to lay one out, so pages keep copying an old grid.
- The app's own page shell still contradicts policy on page width, footer and sidebar state.
- The lint gate reports zero hand-built cards while hundreds exist, so nothing pushes back.

**What to do first**
- Ship the six Tier 0 changes in section 3, starting with the collapsible side column.
- Convert the 14 daily pages, using `/corpora` and `/corpora/{id}` as the models.
- Leave most admin pages at a defined minimum.

**How this was checked:** I read code and did not render pages, so visual claims are "from code". Bash was denied, so commit history comes from your snapshot (HEAD `c09165bf7`, 2026-12-27). CorpusMinder's own policy forums were unreachable (connection refused with HTTP 403), so I did not consult them.

**Paths:** CorpusMinder (CM) templates are under `/opt/work/springboot/corpusminder-spring/src/main/resources/templates/`, and CSS and JS under `.../resources/static/`. Library paths are relative to this worktree.

## 1. Executive Summary: What Changed Since Dec 9 vs What Still Hurts

### What moved the needle

- **Washed-out surfaces:** issue corpusminder-spring#4223 cut literal colours from 35 to 16. The indigo primary button (CM-06) is fixed: `.btn-primary` in `css/tailwind-input.css:901` now uses the accent token.
- **`/corpora` is now the model list page** (issue corpusminder-spring#4841). It has shared filters, table search, a count in the header band and no Filter button.
- **`/corpora/{id}` is the model detail page.** It uses `panelx`, `oconeco/split`, `panelfit` and the shared column chooser.
- **Workspaces got real investment:**
  - Swarm Desk, Lenses and Discover all advanced.
  - Forum main tabs now have `?tab=` addresses (issue corpusminder-spring#4974).
  - Short-name links landed (issue corpusminder-spring#4871).
- **Keyboard registration is healthy:** almost everything goes through `keymap.register`, and the lint baseline for stray listeners is 0.

### What barely budged

| Measure | Dec 9 | Now | Reading |
|---|---|---|---|
| Browser confirm boxes (`hx-confirm`) | 46 | 40 | Slightly better |
| Raw `<table>` | 162 in 116 files | 192 in 129 files | Worse |
| `title=` tooltips | 339 in 107 files | about 386 in 108 files | Flat to worse |
| `localStorage` references | 53 in 14 files | 59 in 16 files | Slightly worse |
| Pages using the shared `tabs` fragment | not measured | 0 | Not adopted |
| Templates using `oconeco/split` | not measured | 6 | 29 others lay out a side column by hand |

**Caveats on the numbers**
- The two snapshots use slightly different patterns, so treat small changes as noise.
- Hand-built card counts are not comparable: 662, 438 and 334 come from three different patterns. The honest statement is "still hundreds".

**Two findings that need no redesign**
- **Search suggestions appear dead on two forum views.** `fragments/forum-work.html:23` and `fragments/forum-inputs-filters.html:16` use `oconeco/table-search`. The script that drives its suggestions, `table-search.js`, is loaded only by `pages/corpora.html:121`. Filtering should still work, because `filters.js` loads everywhere.
- **No theme declares `color-scheme`**, in CM or in the library's CSS. Browser-drawn parts such as dropdown lists, date pickers and scrollbars can therefore stay light on a dark page. This may be part of CM-02, the 1.00:1 contrast finding, which I could not re-measure.

## 2. Structural & Conceptual Misalignments (Beyond Simple Lint Counts)

### Layout & Right-Rail Chaos

**On `oconeco/split` (6 templates):**
- `pages/corpus-detail.html`
- `pages/forum-detail.html` (Advanced view only)
- `forum-advanced-view.html`
- `forum-content.html`
- `admin/corpus-lens-detail.html`
- `concept-builder.html`

**Not on it:** five different approaches, none of which can be resized through the shared splitter.

| Pattern | Where |
|---|---|
| Copy-pasted `grid-cols-1 lg:grid-cols-3 gap-6` + `lg:col-span-2` | concept-detail:72, concept-form:29, term-detail:170, statement-detail:17, guideline-detail:21, stakeholder-detail:27, vocabulary-detail:41, admin/engine-detail:115, admin/template-detail:24, admin/user-detail:32 |
| Fixed ratios | content-detail:122 (2fr/1fr), forum-desk:137 (13fr/7fr), term-filing-workbench:112, admin/term-review:43 |
| Fixed-width asides | mail:20 (`w-56`), question-eval:18 (`w-52`), admin/job-detail:48, concept-hierarchy-detail:58, admin/dashboard-detail:65 |
| Wrapping flex columns | question-detail:55, topic-detail:75, forum-basic-view:108 |
| Home-made resizers | concepts.html (three of them) |

- **No page has a shared way to collapse its rail**, because the library has none. `oconeco/split.html` exposes only `handle(id, defaultPct)`, while UI-FRM-10 says the right column "can close or collapse". The policy promises something the library does not ship.
- **Collapse matters most on:**
  - `/content/{id}`, where reading is the main job.
  - `/forums/{id}`, whose rail stacks up to about nine cards.
  - `/questions/{id}`, which wraps three columns.
  - `/corpora/{id}`.
- **Default width breaks UI-GEN-02.** `layouts/main.html:793` caps pages at `max-w-7xl` unless the user picked full width. The default is `COMFORTABLE` (`UserSettings.kt:75`), and only five controller sites override it.
- **Seven pages centre themselves a second time**, including `profile-settings`, `help` and `me-interests`.
- **Every page carries a footer** (`layouts/main.html:802–820`), against UI-FRM-09.

### Card / Panel & Height-Resize Inconsistency

- **Two things are called "panel".** The app's `.panel` class (`tailwind-input.css:1015`) sits beside the library's `oconeco/panel`, with different borders and no collapse or resize.
- **One page can mix three card styles.** `concept-detail.html` has `panelopen` panels, a hand-built hits section and `p-6 shadow-sm` cards. `/corpora/{id}` still has 11 hand-built matches below its good top half.
- **Swarm Desk fights the library.**
  - Six panels in `forum-desk.html` each repeat a long class string to cap height at `28rem`, which UI-TBL-50 discourages.
  - `tailwind-input.css:1169` hides the shared table's expand button there.
- **Nested scrolling persists.** I counted 60 `max-h-` caps in 40 files. The expanded row in `/forums` puts a `max-h-48` scroller inside a table row.
- **Bloat:** `admin/system-config.html` spends 13 padded cards on read-only facts. `admin/concept-import.html` spends another 13, with `text-3xl` counters.

### Information Density & Visual Hierarchy

- **Headings run large.** I found 280 `h1`/`h2` tags at `text-lg` or above in 138 files, while UI-GEN-12 sets titles at `text-base font-bold`. `/statements` still has an `mb-8` hero header.
- **Always-visible explanations take up space.** `/questions` keeps a permanent status legend in a fixed four-column grid. Swarm Desk and Concept Detail use paragraphs where the panel `help` slot belongs (UI-PNL-09).
- **There are three front doors:**

| Route | Job today | Problem |
|---|---|---|
| `/` | Clean search box, submits to `/discover` | Dashboard link is 12px muted footer text |
| `/dashboard` | Quick Search, statistics, recent items | Quick Search posts to the older `/search`, not `/discover` |
| `/discover` | Full research workspace | 1,027-line template with two query boxes and its own column system |

**Suggestion:** make `/` the single landing page, move the recent searches and recent content panels below its search box, and redirect `/dashboard` to it. Fairly confident (60–79%), because I have no usage data.

- **Pro:** one search destination, and one old collapse system retired.
- **Con:** changes a familiar bookmark. Blast radius is two routes and their controllers.

### Tables, Filters & Tree Views

- **Submit-to-filter is still common.** 43 templates have a button labelled exactly "Filter": 21 admin pages, 20 other pages and 2 fragments. That breaks UI-FLT-04, which wants filters applied on change.
- **Ten working pages have their own rows-per-page dropdown** outside the pager, against UI-PGR-05. Examples are `content.html:60`, `needs-you.html:67` and `topics.html:33`. `corpus-detail.html:174` adds an eleventh under another name.
- **Raw enum values** appear as dropdown choices in `/content` and `/forums/{id}/needs-you`.
- **Raw tables hide inside modern pages:**
  - "Document matches" on `/corpora`, with a hand-made pager.
  - `swarm-desks.html`, which is unsorted.
  - Both lists in `reading-lists.html`.
- **Trees split two ways.** `/concepts` uses Wunderbaum with its own storage, while `/corpora/{id}` uses the shared Table/Tree toggle. UI-TBL-46 wants a hierarchy shown as a tree table. Concepts may need an exception, but that should be decided and written down.
- **Column overload:** Dec 9 recorded 13 columns on `/corpora` (CM-04). I did not recount them.

### Keyboard Navigation & Focus

The mechanism is sound, but the same keys mean different things:

| Key | Meanings today |
|---|---|
| `d` | Mark done (item), close or reopen (forum review), detail view (Discover) |
| `o` | Open row (Swarm Desk), overview (Discover) |
| `e` | Expand row (tables), edit label (forum review) |
| `j` / `k` | Move between rows (tables), change page (question triage), move between results (Discover) |
| Focus search | `f` on Needs-you, `/` on Swarm Desk, `Ctrl+/` in the library's table search |

- **Small actions replace the whole page.** `hx-target="body"` appears 52 times in 25 files. Adding or removing a concept synonym redraws everything, which puts focus and scroll position at risk (UI-GEN-05).
- **The focus helper I found runs only on page load.** `js/app.js:123–146` handles arriving at a `#button` address, not focus after a partial update.
- **Hand-made tabs lack semantics.** `content-detail.html` has seven underline buttons with no `role="tab"` and no `?tab=` address.

### State Persistence Split-Brain

| Store | Used for |
|---|---|
| `UserPanelPreference` (`/prefs/panel/{id}`) | Three dashboard cards via `js/panel-collapse.js`, which also writes localStorage |
| `PanelState` (`/me/panel-prefs`) | Library panels and splits |
| `user_view_prefs` | Table settings |
| Discover's own endpoints | Its page view and columns |
| Raw localStorage | Sidebar, concept workspace sizes, number and markdown toggles |

- **The sidebar is the most visible case.** `layouts/main.html:938–1021` reimplements collapse with localStorage, although the library's `frame.js` does this on the server (UI-FRM-13). It is applied after the page loads, so a visible jump is likely.
- **Basic/Advanced exists three times:** the forum switch, Discover's own, and `oconeco/view-mode`.
- **Some localStorage is legitimate:** the guest fallback in `palette-groups.js` and the device-local `jobs-auto-refresh.js`.
- **Possible shared-width bug:** `forum-advanced-view` and `forum-detail` both save under `forum-cols` on the same page, so one may overwrite the other. I did not confirm whether that is intentional.

### Dark Mode & Token Drift

- **Inputs skip the tokens.** `.ui-input` and `.ui-select` exist (`tailwind-input.css:931`), but `/content`, `/forums/{id}/needs-you`, `/statements` and Concept Detail hand-write fields without surface or ink colours.
- **Loading skeletons use fixed light greys** (`tailwind-input.css:850–861`), so they will glare on dark themes.
- **Default focus rings are a literal blue** (`tailwind-input.css:148`) wherever a page does not name a ring colour.
- **Other literals:** slate resizer bars in `concepts.html`, plus navigation markers and the avatar gradient in `layouts/main.html`.

## 3. Pragmatic Migration Ladder (270+ Templates Without Boiling the Ocean)

### Tier 0: six changes that fix dozens of pages at once

CM builds against the library's floating `main`, so library changes reach it on its next build. Additive changes are safe; changed defaults need a CM check first.

- **A1. Side column wrapper with collapse (library).** Add `split :: row(id, defaultPct, main, rail, railTitle)` with a collapse button. Save collapsed state and width in `PanelState`. This unblocks 29 templates.
- **A2. Form controls that follow the theme.**
  - Declare `color-scheme` in every theme block, in both the library and CM.
  - Add a base rule giving text inputs, selects and textareas the surface and ink tokens. Page classes still win over it.
  - Set 16px inputs on phones, which covers CM-15.
- **A3. Page shell follows policy (CM).** Remove the width cap at `layouts/main.html:793` and take the footer off working pages. Changing only the Kotlin default is not enough, because existing users have `COMFORTABLE` stored.
- **A4. Adopt the library's frame (CM).** Replace the sidebar script with `frame.html` and `frame.js`.
- **A5. Load `table-search.js` and `tabs.js` in the layout (CM).** This should restore forum search suggestions immediately and remove a per-page step people forget.
- **A6. Make the lint gate see the real problems (CM).**
  - `hand_built_card` matches only `rounded-lg border border-line`, so it misses `bg-surface rounded-lg shadow-sm p-6`.
  - Add counts for Filter buttons, `name="size"`, hand-made tabs, `hx-target="body"`, `title=` and the copied three-column grid.
  - Baseline at today's numbers so that only increases fail.

### Tier 1: 14 daily pages

| Item | Route and template | Wrong today | Recipe |
|---|---|---|---|
| B1 | `/content/{id}`, `content-detail.html` | Fixed 2fr/1fr grid; seven hand-made tabs; full reload to add a tag | A1 wrapper, `oconeco/tabs` with `?tab=`, partial tag updates |
| B2 | `/forums/{id}`, `forum-detail.html` and view fragments | Basic view has no splitter; rail of up to nine cards; hand-built process card | A1 for both views, collapse low-use rail panels, separate split ids |
| B3 | `/forums/{id}/needs-you`, `needs-you.html` | Filter button, size dropdown, raw enums, filters split in two | Copy the filter block from `corpora.html`; use pager Rows |
| B4 | `/forums/{id}/desk`, `forum-desk.html` | Fixed 13fr/7fr; six repeated height caps; whole panel area replaced every 30s | A1, a compact panel variant (C2), refresh each panel separately |
| B5 | `/forums`, `forums.html` | Filter button; explicit Save in expanded row; status pill duplicates notifications | `filters :: panel`, autosave, remove the pill |
| B6 | `/content`, `content.html` | Four selects plus size and Filter; table nested inside the form | Same recipe as B3; move the table out of the form |
| B7 | `/questions`, `questions.html` and `questions-table.html` | Permanent legend; Filter button | Legend into panel `help`; shared filters |
| B8 | `/questions/{id}`, `question-detail.html` | Two layouts still "on trial" since 2026-10-20; three wrapping columns | Choose one layout, then A1 |
| B9 | `/discover`, `discover.html` | Two query boxes; own column and view systems; about 550 lines of inline JS with debug logging at :886 and :892 | Move the JS to a file, remove the logging, one query box; keep the columns until C3 |
| B10 | `/concepts`, `concepts.html` | Mouse-only resizers; fixed 630px and 760px heights; localStorage sizes | Nested splits (C3), server-saved sizes, shared tabs |
| B11 | `/concepts/{id}`, `concept-detail.html` | Three card styles; whole-page swaps for synonyms and guards | A1, all cards to panels, partial swaps with focus returned to the input |
| B12 | `/` and `/dashboard` | Two landing pages, two search engines | Merge as in section 2; retire `panel-collapse.js` |
| B13 | `/statements`, `statements.html` | Hero header; two separate filter cards | One filter panel, compact title |
| B14 | `/mail`, `mail.html` | Ten-field form with Filter; fixed aside; `↗` at :126 (CM-11) | Shared filters with a short Basic set; A1 |

`/corpora` and `/corpora/{id}` need only leftovers fixed: the "Document matches" table, the `content_size` dropdown and the lower hand-built cards.

### Tier 2: convert by pattern, not by page

- **Three-column detail pages (10 templates).** Build one shared detail layout from A1 plus panels, prove it on `/concepts/{id}`, then apply it to term, statement, guideline, stakeholder, vocabulary, engine, template and user detail. `concept-form` needs a form variant.
- **Filtered lists (the remaining Filter-button pages).** Apply the `/corpora` recipe to items, sources, topics, tags, organizations, stakeholders, guidelines, vocabularies, investigations and suggestions.
- **Hand-tabbed workspaces (11 files).** Move to `oconeco/tabs`; `forum-advanced-view` and `forum-content` are the largest.
- **Queue and workbench pages.** Term filing, term review and question evaluation share a "list beside work area" shape and should share one layout.
- **Attached-item pages.** Use `admin/corpus-lens-detail.html` as the template (UI-TBL-57 to UI-TBL-63).

### Tier 3: a floor for the long tail

**Minimum acceptable state for the 120+ admin and legacy routes:**
- Shared page header (`fragments/admin-page-header.html`), so one heading fix reaches many pages.
- Readable controls in every theme, which A2 mostly provides.
- No sideways page scroll on phones.
- The shared table for any list that can grow.
- No new lint violations. Convert a page fully only when someone is already changing it.

**Cheap density win:** one shared "facts panel" fragment would shrink `admin/system-config.html` and similar read-only pages.

**Consolidate or retire, after checking usage logs:**
- The three search-history pages (CM-18).
- `/dashboard`, as above.
- `swarm-desks.html`, as a filtered view of `/forums`.
- `/search` as a separate results page, once `/discover` covers it.
- `/fetchers`, whose contradiction (CM-16) should be resolved before restyling.

## 4. Cross-App Implications (What CorpusMinder Reveals About oconeco-ui Itself)

- **C1. The panel fragment is hard to call.** `panelfit` takes 16 positional arguments; `corpus-detail.html:147` passes a run of `null, null, null, null, true`. Callers also need a dummy `th:if="${false}"` block to hold the body. A `PanelModel` object, like `TableModel`, would remove a real reason to hand-build cards.
- **C2. There is no compact panel for dashboards.** Swarm Desk's six repeated height caps are a missing variant, not carelessness. Add `size=compact` with a capped body and sticky table header, and adjust UI-TBL-50 to allow it.
- **C3. `split` assumes exactly two columns.** Concept Builder, Concepts and Discover all need more.
  - Support nested or three-pane splits.
  - Support collapsible compare columns, which Discover already built as `data-dcol-toggle`.
  - Concept Builder's two modes share one saved width (`builder-cols`), so saved widths may need a mode key.
- **C4. Policy got ahead of the library.** UI-FRM-10 requires a collapsible right column that no fragment provides. Each rule should name the fragment that satisfies it, or be marked "not yet built".
- **C5. Scripts are too easy to forget.** A fragment that silently loses features without its script invites the forum search bug. Offer one bundle, or log a console warning when the markup exists without its script.
- **C6. Keys need shared meanings.** The library owns the mechanism but not a vocabulary. Reserve `j`, `k`, `e`, `o` and search focus, and let pages define the rest.
- **C7. Lenses show the system can work.** `admin/corpus-lens-detail.html` combines split, panels and the shared table cleanly. When a page fits the two-column shape, adoption is straightforward.

## 5. Concrete Candidate Epics / Issues (Drafts Only — Do Not File)

Ranked by leverage. I did not search either tracker for duplicates, so check before filing.

### For `oconeco-ui`

- **D1. Collapsible side column: `split :: row`.** Covers A1.
  - **Done when:** collapse and width survive a reload on another device, the keyboard can collapse and restore the rail, and phones stack cleanly.
- **D2. Theme-aware form controls and `color-scheme`.** Covers A2.
  - **Done when:** inputs, dropdown lists and date pickers meet contrast in every theme, checked in a browser.
- **D3. Panel model object and compact variant.** Covers C1 and C2.
  - **Done when:** Swarm Desk needs no custom height classes and old calls still work.
- **D4. Multi-pane splits and compare columns.** Covers C3. Depends on D1.
  - **Done when:** `/concepts` can drop its three home-made resizers.
- **D5. Shared key vocabulary and missing-script warning.** Covers C5 and C6.
  - **Done when:** the rules index lists reserved keys and a test catches conflicts.

### For `corpusminder-spring`

- **D6. Page shell cleanup.** Covers A3, A4 and A5. Ship A5 first as its own small PR, since it should repair a live defect.
  - **Done when:** pages use full width by default, sidebar state is saved on the server, and forum search shows suggestions.
- **D7. Widen the UI lint gate.** Covers A6.
  - **Done when:** the baseline shows real card counts and a new Filter button fails the build.
- **D8. Epic: filtered lists adopt the `/corpora` recipe.** Start with B3, B6, B5, B7, B13 and B14.
  - **Done when:** no non-admin page has a Filter button or its own size dropdown.
- **D9. Epic: detail pages adopt one shared layout.** Start with B1, B11 and B2. Depends on D1.
  - **Done when:** the copied three-column grid is gone from all 10 templates.
- **D10. One landing page and one saved-state path.** Covers B12, `panel-collapse.js` and the remaining localStorage view preferences.
  - **Done when:** `UserPanelPreference` has no callers and can be removed.

**Suggested order:** D6 (the script fix only), D1, D2, D7, then D8 and D9 side by side. Very confident (80+%) on the first four; fairly confident (60–79%) on the later sequencing.

**Pending your approval:** file D1, D2, D6 and D7 as real issues after a duplicate check (yes/no). I recommend yes, very confident (80+%). Filing changes no code. When built, D2 and D6 would alter nearly every CorpusMinder page, and D2 would also reach the other apps using the library.
