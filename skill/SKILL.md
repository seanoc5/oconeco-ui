---
name: oconeco-web-ui
description: UI rules for every OconEco Spring Boot + Kotlin + Thymeleaf + HTMX app (corpusminder, fand-app, SAMlytics, civicstrata, spring-search-tempo). Use when creating or editing any page, template, fragment, list/index table, form, detail page, keyboard shortcut, header/menu chrome, colour/theme, or client-side JS in those apps. Replaces the retired index-list-pages skill.
---

# OconEco web UI

Source of truth: `docs/oconeco-ui-policy.md` in the **oconeco-ui** repo, shipped next to this
file as `reference/oconeco-ui-policy.md` (read that copy; it works inside swarm containers)
(local `/opt/work/oconeco/oconeco-ui`, https://github.com/seanoc5/oconeco-ui; moved out of
corpusminder-spring 2026-10-15). Each app's colours, theme status and the shared layout are in
`reference/app-palettes.md`. This skill is the working summary. If they disagree, the
doc wins. Repo CLAUDE.md files override both on repo-specific syntax gotchas.

**Read the Charter first:** `reference/ui-charter.md` (source `docs/ui-charter.md`) is the one-page, human-owned top layer of all UI guidance and wins over this skill and the policy when they disagree. Mechanical enforcement lives in the diff-scoped ratchet CI linter. Conflict order: don't lose user work › accessible and keyboard-operable › predictable › recognisable › dense › attractive. Audience: expert by default, learnable by a newcomer without training.

Edit this file in that repo's `skill/` directory, never in `~/.claude/skills/oconeco-web-ui`:
that is a copy the repo's git hooks overwrite on every commit and pull (a symlink would
dangle inside swarm containers). Record a decided rule here and in the policy's decision
log, then commit;
discussion belongs in corpusminder's OconEco › IT/Apps forum, not here.

**Audience:** one keyboard-first power user on a desktop browser. Information density
and clear hierarchy beat looks. Phones only need to not break: follow the eight mobile-safe rules in policy P1 (`docs/mobile-baseline.md`).

## Top rules most often broken

OconEco UI — top rules most often broken in templates (do not copy legacy markup nearby):
- UI-FLT-01, UI-FLT-04: Filters live in `oconeco/filters :: panel` and apply on change — never add a `>Filter</button>` or submit button (only `<noscript>` Apply).
- UI-FLT-06: Table search is `oconeco/table-search` (`box` or `field`), never a hand-written filter/search `<form>` or raw input listener.
- UI-PGR-02, UI-PGR-05: Page sizes default to 20 (main) / 10 (rail); `oconeco/table` renders the pager's `Rows` select — never hand-write `<select name="size">`.
- UI-GEN-06, UI-TBL-11: Never use `title=`/`th:title=` (except `<abbr>`/`<title>`); tooltips and column headers (including primary) use formatted `oconeco/hover-card` that explain meaning (never echo the label).
- UI-COL-01, UI-COL-07: Theme tokens only (`bg-surface`, `text-ink`, `border-line`) — never literal Tailwind colours (`bg-white`, `text-gray-*`) or gold/amber/`text-accent` text on light surfaces.
- UI-GEN-12: Table cells, values and statuses use full `text-ink`; `text-ink-muted` is strictly for secondary metadata, never to dim content or "off" rows.
- UI-PNL-01, UI-GEN-03: Every titled card is `oconeco/panel :: box(id, title, body, ${ {…} })` (viewport-fit + `resize-y` on by default) — never hand-build `rounded border` cards or `p-6` slabs; index tables have no card wrapper.
- UI-PNL-04, UI-DET-08: Every page with a right-hand supporting-cards rail uses `oconeco/split :: handle(id, defaultPct)`, saved in `PanelState.widthPct`.
- UI-TBL-09, UI-TBL-17: Dates use compact helpers (`Cell.agoCompact` / `dateCompact` / `dateStacked`: `3 h`, `10-03`) with full timestamp in hover — never `"3 hours ago"` in templates.
- UI-TBL-27, UI-TBL-33, UI-TBL-45: Use `oconeco/table` (no raw `<table>`); one-line `truncate` rows; plain `tabular-nums` counts and `oconeco/entity-icons` (no bordered `.badge` boxes on counts/types).
- UI-DET-07, UI-TBL-63: Every button is `oconeco/button`; never repeat solid `btn-primary` per table row.
- UI-FRS-03, UI-FRS-12: Never use `hx-confirm`/`confirm()`/`alert()` (use Undo or `oconeco/confirm-dialog`); two-state values are one `<button aria-pressed>` state pill.
- UI-KEY-01, UI-TPL-07, UI-TBL-23: Register shortcuts in `keymap.js` (no raw `keydown`), init JS in `htmx.onLoad` (no inline `<script>`/CDN), and store view/panel prefs server-side (no `localStorage`).
- UI-DET-15: Put `whitespace-pre*` on the text leaf, never on a container element with child tags.
- UI-TBL-10, UI-TBL-64: Leave absent/unanalyzed table cells genuinely blank (no `—`, `--`, or `not analyzed` filler); render Owner as a human/bot/shared glyph with details in hover.
- UI-GEN-13: Active tabs/segmented toggles use solid fill (`bg-accent text-accent-ink font-semibold`, ≥3:1 vs strip) and full `text-ink` on inactive tabs — never `bg-surface` vs `bg-surface-2` + hairline; `?tab=` overrides saved tab.
- UI-TPL-14: Panel options are a map: `box(id, title, body, ${ {open: false, help: h} })` (space in `${ {`), never the 16-argument `panelfit(...)`; slots: `boxslots(...)`; unknown keys fail `panel-option-keys`.
Load the oconeco-web-ui skill before writing markup.


## Charter rules (decided 2026-12-31, issue #261)

These sit in the Charter (`reference/ui-charter.md`); the list above is generated from the rules index.

- UI-GEN-17: Every page is **Workspace Mode** (dense 28px rows, keyboard-first desktop, body 15px, tables at least 14px) or **Public / Viewer Mode** (15–16px type, clearer empty and first-visit cues, forgiving mouse and phone flows, no nav link to a 403 page); never mixed.
- UI-COL-13, UI-TBL-66, UI-COL-14: Two border tiers (outer panels and regions `--line` ≥ 3:1; inner table rows and sub-groups `--hairline` ≥ 1.5:1); at most two coloured signals per table row; per view one accent, at most three status colours, one categorical colour family.
- UI-COL-15, UI-TBL-67: Paint four surface tiers (`--page` › `--surface` + `--line` › `--band` / `--surface-2` › `--control-bg`, tier four: not defined in the library yet, waits for issue #295, so do not paint it until then), never white on white; never stretch a narrow-column table across ~1,900px (pair tables in a 2-column grid).
- UI-GEN-18: On desktop list pages the first table row starts within ~160px of the top; no stat-card walls above the data.
- UI-GEN-19: Empty lists, 403, 404 and 500 stay inside the app chrome, say why in one plain sentence and offer one valid next click; never raw JSON or `999 - None`.
- UI-GEN-21: Cap long prose at `65ch`–`75ch` (`max-w-[68ch]`); pair prose with replies in two columns via an `@container` query at `48rem`, stacking when the panel narrows.
- UI-GEN-20: Every rule names its enforcement (component default, automated check, human judgement); one complaint on one page is a fix, a rule only on a second page or app.

## Where each app stands (check before writing markup)

- **Shared components live in `oconeco-ui-lib`** (this repo, a git submodule at
  `oconeco-ui/` in each app): fragments `oconeco/table`, `oconeco/mini-table`,
  `oconeco/column-chooser`, `oconeco/panel` (`panel`/`panelx`/`panellevel` for a non-h2 title; **every card is a panel**,
  main column included, never hand-built; every panel collapses; viewport-fit `data-fit-viewport="true"` and vertical
  resize `resize-y overflow-auto` are **both on by default** in `panel.html` — opt out with `resize-none` in `bodyClass`
  and a template comment only for fixed fact blocks / one-line forms whose content can't grow (`resizable: false`), or `fit: false`
  to disable viewport-fit; never resize panel width directly: **every page across every app with a right-hand
  "supporting cards" rail layout must use `oconeco/split :: handle(id, defaultPct)`** between columns at `lg`+, saved in
  `PanelState.widthPct`; load `oconeco/js/panel.js` and `oconeco/js/split.js`; panel option keys for `box`:
  `open`, `resizable`, `fit`, `headingLevel`, `help` (a `PanelHelp` or a plain Map with `text`, `keys`, `moreHref`),
  `bodyClass`, `cueClass`, `advanced`, `advancedCount`, `itemSingular`, `itemPlural`; a header-right control, title
  aside or cue chips use `boxslots(id, title, body, opts, headerRight, titleAside, cues)`), `oconeco/empty`,
  `oconeco/button`, `oconeco/confirm-dialog`, `oconeco/composer`, `oconeco/hover-card`, `oconeco/view-prefs-toolbar`,
  `oconeco/entity-icons`, `oconeco/taxonomy`, `oconeco/display-mode`, plus `keymap.js`, the omnibar
  (`command-palette.js`) and the toasts. See `docs/oconeco-ui-lib.md`.
- **Panel help and dense settings cards (UI-PNL-09, UI-PNL-15, UI-PNL-16; decided 2026-12-31, #423):** every titled
  panel passes `help` (`PanelHelp`), which gives the title's short hover card and a visible `i` "About <title>" button
  right after the title (real button, 24px or more; click, Enter or Space opens a popover, Esc or an outside click
  closes it; it never folds the panel). The popover says what the card shows, how to read it, when to use it and links
  the guide, about 120 words at most (`PanelHelp(text, keys, moreHref, shows, howToRead, whenToUse, guideHref)`). A card
  of many settings may offer **Compact / Expanded** (never Basic / Advanced; default Compact, remembered per viewer):
  Compact shows each setting as one `name value` button that opens its control in a popover, marks changed settings,
  keeps unset ones behind "More" and prints no explanations inline (they live in the popover or About). Rule text only;
  no shared fragment until a second page needs it.
- **corpusminder** is still the prototype: a new shared piece is built and proven there,
  then moved into the lib. Still app-local in corpusminder today: `fragments/ui/field`
  (edit in place) and the chrome (left menu, header, Focused/Complete toggle). The shared themes
  (`themes.css`) now ship in the lib; each app's move onto them is tracked in oconeco-ui#7. Don't
  invent a one-off component that a shared one will replace.
- **Tailwind 4 is the standard** for every app (decided 2026-11-05; how-to in
  `reference/tailwind-4.md`). corpusminder (Tailwind 3.4) and fand-app (Tailwind 3 +
  daisyUI) upgrade in place as planned projects. Don't hand-convert a page to v4 syntax inside
  an unrelated issue, and don't add v3-only syntax (`tailwind.config.js` entries,
  `@tailwind` directives, `flex-shrink-*`, `bg-opacity-*`).
- **fand-app** is the second prototype. It's Tailwind + daisyUI, has a `/` omnibar and
  uses htmx-spring-boot. It adopts the shared layer after corpusminder.
- **SAMlytics, civicstrata, spring-search-tempo** are on Bootstrap 5 today and will
  **all move straight to Tailwind 4** (decided), with the default colour palette removed
  (`@theme { --color-*: initial; }`) from the start, so literal colour classes don't compile. That move is a planned project per app, not
  something to do inside an unrelated issue. Until then, apply the behavioural rules
  (tables, keys, editing) with the existing CSS, and don't add new Bootstrap-only
  widgets that will be hard to port.
- **Challenge smells anywhere**, the prototypes included: duplicated markup, inline
  scripts, entities passed to templates, ad-hoc `keydown` listeners, literal colours.
  Fix them where you touch them or file a follow-up. Don't copy them.

## Tables (index/list pages)

1. **Primary field first:** label, then name, then title, then url, then
   "Untitled #id". It's always column 1 (after the leading type glyph, which expands the
   row) and is the default sort. Its text is the row's one link to the detail page
   (see "Full by default" below).
2. **No id column.** id, uuid, created and updated go in a hover card on the primary
   field. It opens after ~400ms hover or on keyboard focus (`i`) and is an HTML
   `popover`, never `title=`.
3. **Server-side paging with Spring's native params:** `page`, `size` and
   `sort=field,dir`. Bind them with `Pageable` + `@PageableDefault`/`@SortDefault`.
   Don't add new `sortBy/sortDir/direction` variants. **Default page sizes (decided 2026-12-12, #272):**
   **20 items/page** (`PageSizePolicy.DEFAULT`) for main tables (index/list pages and main-column detail
   cards) and **10 items/page** (`PageSizePolicy.RAIL_DEFAULT`, `MiniTableModelBuilder.DEFAULT_PAGE_SIZE`)
   for side-card / right-rail tables; choices 10/20/50/100/200, plus 500/1000 for POWER_USER+ only. Enforce the role
   limit server-side (clamp an over-limit `size`, never trust the URL); a heavy page
   may cap lower with a stated reason, never higher (corpusminder #1329). The
   pager is always at the **bottom**, and also at the top on wide tables where space
   allows (decided 2026-12-29, #381); it shows "Showing X–Y of Z". Never page in
   the controller without rendering a pager.
   **Item count:** every table shows the **filtered** total (the same query the rows
   come from; it changes after every search, filter, sort or page swap, htmx swaps
   included). It is always at the **bottom**, and "0 items" when nothing matches, never a
   hidden bar. It is also at the **top** when there is room: by default on `xl` (1280px)
   and wider, for a table with **6 or more body-content columns** (data columns; not the
   bulk-select, expand or actions column). A page can force it on or off with
   `TableModelBuilder.topCount(true/false)`. Below the threshold the pager
   is needed at the bottom only. Hand-written
   tables follow the same rule.
4. **Sortable headers** with ▲/▼ and `aria-sort`, on **every** column of every table and
   sub-table; a column that can't sort says why in its header hover card.
5. **Filters** sit in an `oconeco/filters :: panel` above the table and **apply on
   change: no "Filter" button.** Selects, checkboxes, radios and dates apply at once;
   text applies after `delay:300ms` or on Enter. Collapsed by default unless a filter
   is active; the band shows the count ("Filters (2)"); a real "Clear filters" button
   shows while one is active. **Expose all reasonable filter-friendly fields** (decided
   2026-12-18, `UI-FLT-09`): include practical filterable columns/attributes (categoricals,
   status/processing, owner/access type, analyzed/empty state, date ranges), not just a bare
   subset. **The table's search box is `oconeco/table-search`**
   (`box(...)` on its own, `field(...)` inside the filters panel): search as you type
   over title and description, the table filters in place, and up to 8 suggestions
   (title with the match highlighted, a muted snippet) drop under the box from the app's
   suggest endpoint (`GET <suggestUrl>?q=` returning `role="option"` + `data-href`
   items; contract in the fragment comment). ↓/↑ move, Enter opens the selected row,
   Enter with none selected just applies, Esc closes the list, a second Esc leaves the
   box; Ctrl+/ focuses it. Never hand-write a search input with its own listeners.
6. **State lives in the URL** (`hx-push-url`, `hx-include` across controls).
   Reloading a filtered, sorted view shows the same rows.
7. **Inline row expansion** (`e`/F2) for editing. A separate edit page is optional.
8. **Search engines:** chips for Keyword·Solr (default) and Semantic·pgvector, plus
   more later. The selection is remembered per user per table. With 2+ engines, the
   search bar offers a **side-by-side narrow compare**: one column per engine showing
   rank, primary field and snippet, with items only one engine found highlighted.
9. **Dense:** table text at least 14px (compact floor; comfortable 15–16px; set via `<html data-density="compact|comfortable">` tokens `--table-fs`/`--row-h`/`--cell-py` in frame.css, never hardcoded `text-sm`/`leading-7`), cells about `px-3 py-1.5` (6px is a padding step; steps are 4/6/8/12/16), an index table sits on the page directly with no panel wrapper (it is not a card),
   no `p-6` slabs. Numbers `tabular-nums` and right-aligned. Dates are compact (decided
   2026-12-07): `3 h`, `2 d`, `3 wk`, `2 mo`, `1 y` (`Cell.agoCompact`), or an absolute
   `MM-dd` this year / `yyyy-MM-dd` earlier (`Cell.dateCompact`); the full form ("2 months
   ago — Tuesday 2026-10-03 15:15 EST") is in the hover. **Empty cells stay blank; no filler
   (reverses 2026-12-07 `—` rule; decided 2026-12-18, `UI-TBL-10`):** leave absent, not-applicable
   and unanalyzed cells genuinely blank — no `—`, `--`, `N/A`, `none`, or `not analyzed` text;
   explain blankness in the column header hover card. Keep muted `.cell-empty` (~25% opacity) only
   for real numeric `0` when zero is meaningful. **Column header hover cards (#272; expanded 2026-12-18):**
   every non-trivial column header — including the primary column when rows carry access/state badges
   (e.g. `Key-linked`, `Shared`) and every domain/pipeline column (e.g. NLP, Embedded, Text, Fragments,
   Type) — must provide a `col.title` explanation (rendered as a formatted `oconeco/hover-card`, never
   `title=`, never echoing the label) so new users understand what each column or badge means, its
   values, and why a cell may be blank; dense tables with several badges/glyphs may add a collapsible
   Key/Legend. Fading-green freshness tokens `--fresh-1`…`--fresh-4` on a
   fast (days/weeks) or slow (months/years) scale, never red.
   **Row states (2026-12-08):** hover = light tint (`--row-hover`); selected = keyboard
   cursor row or last clicked/expanded row = heavy tint (`--row-selected`) plus a 4px accent
   left bar and a bold label (the label element itself, not the cell), kept when the pointer leaves, and unchanged by hovering it (`data-selected`, set by
   `table-expand.js`). The expand cue is a muted chevron `▸` (60% opacity until row hover, turns
   when open), never `↗`. The pop-out icon (below, 2026-12-09) is the one "open detail page" glyph; the lib draws it and the chevron.
   **Selected items are obvious (2026-12-30, UI-GEN-15, #413):** rows, tree nodes, lists, side-menu items and palette results show the
   selection with at least two cues besides hue (`--row-selected` fill, 4px accent edge, bold primary text); hover, focus and selected stay
   distinguishable; "calm"/"quiet" rules never apply to the current selection. Edge >= 3:1 against the surface, text on the fill >= 4.5:1,
   fill >= 1.40:1 against the surface (text contrast caps it). Never lighten `--row-selected`; `washed-out.spec.js` checks every theme.
   **Glyph cells & no distracting cell boxes** (decided 2026-12-08, strengthened 2026-12-12, #272):
   never wrap plain numeric counts or doc-type labels in bordered `.badge` boxes inside tables. Use plain
   `tabular-nums` numbers (`Cell.number`), prefer coloured doc-type icons with a plain-language hover-card
   description (`Cell.contentType(type)` for the shared `--type-*` map or `Cell.glyph(key, label, colorToken, icon)`:
   `oconeco/entity-icons` + `oconeco/hover-card`, never `title=`, narrow column), and reserve status colours
   (`text-ok`, `text-warn`, `text-bad`, or a subtle status dot/pill) strictly for actual status states without
   heavy rectangular borders around numeric cells. **Owner glyph (decided 2026-12-18, `UI-TBL-64`):**
   render Owner as a compact colour-coded glyph distinguishing human user vs. bot/system/API client vs.
   shared/unowned, with the full display name/handle/id in the hover card (`aria-label` + sr-only text,
   narrow column) instead of raw id strings (`user-28`, `api-client-9`). **Status columns are the exception
   (decided 2026-12-28, `UI-TBL-65`, #337):** use `Cell.status(key, word, StatusTone)` -- a coloured glyph plus a
   short visible word (`Failed`, `Running`, `Pending`) on one line; Visibility/Owner/Pipeline stage/Notes presence
   and Content type stay compact glyphs (Content type may add a collapsible Key/Legend, `UI-TBL-11`). Dates default to the stacked `Cell.dateStacked(instant)` (compact date over a
   muted `today` / `yesterday` / `4 wk` / `2 y`, full form in the hover) where row height
   allows; one-line rows use `Cell.dateCompact`.
10. An empty state that says why it's empty (filters active?).
    Per-view settings live in **one "Table settings" menu** per table (the lib's
    `oconeco/column-chooser :: chooser(table)`, corpusminder #1283/#1329; formerly the
    "Columns" chooser): a Rows per
    page section, then Columns (pick **and order**: `cols=` order is the column order; move up/down or Alt+↑/↓, Reset to default), and any future setting (density, …) as another section. Never
    another settings button.
    **The pager also has a `Rows` select** (decided 2026-12-09, oconeco-ui#193; reverses the old
    "never a separate page-size select"): at the right of the bottom pager from `sm` up, hidden below.
    It applies at once, goes back to page 1 and saves the same view pref as the menu's section, which
    stays. The pager's page number is an editable box (Enter or blur goes there; out of range clamps to
    1..last; a non-number puts the current page back); `oconeco/table` renders both, never hand-roll them.
11. View preferences (columns, density, page size, engines, filter panel open) go
    server-side, in `user_view_prefs(user_id, view_key, prefs jsonb)` once it exists.
    Boundary (decided 2026-12-09): table view state (columns, sort, page size) goes in
    `user_view_prefs`; layout state (panel fold/height, splits, omnibar/Heuresis box, frame) goes in
    `PanelState`.
    Never `localStorage`, except for throwaway UI state. Each save replaces the whole
    view (blank = app default, last save wins). Once *any* table parameter is
    present, sort, filters, search, page and engines come only from the URL (never gap-filled
    from saved prefs, so two tabs stay independent); saved page size and columns still apply
    unless the URL sets `size=` / `cols=`, and the saved size is not applied to a link that
    points at a later page.
12. **A two-state pill is its own toggle: never a pill plus a separate toggle link**
    (decided 2026-11-24, oconeco-ui#77). A status such as Status (Enabled/Disabled) or
    Routing opt-in is ONE `<button>` pill; no "Enable/Disable" text link beside it. See
    "State pill" below.

**State pill** (a two-state value that a click flips):
- A real `<button type="button">` wearing the shared `badge` classes, never a `<span>` or
  `<a>` with a click handler. Visible text is the **current** state ("Enabled", "Opted in").
- `aria-pressed="true|false"` is the on/off state. Keep the accessible name constant
  (`aria-label` = the attribute's name, "Status" or "Routing opt-in"); if the name changed
  with the state, `aria-pressed` would announce the state twice.
- Affordance: pointer cursor plus a visible hover and `:focus-visible` ring, so it reads as
  clickable and not as a plain badge. The hover card (never `title=`) says what the click
  does ("Click to disable"). On = `badge-ok`; off = neutral, not `badge-bad` (off is a
  choice, not a fault). The state is also the text, so colour is never the only signal.
- Behaviour: `hx-post` to a flip endpoint, `hx-target="this"`, `hx-swap="outerHTML"`,
  `hx-disabled-elt="this"`. The response is the whole pill in its new state (htmx swaps
  it, so the row's other cells stay put), with an `aria-live` status or an `HX-Trigger`
  toast. A reversible flip runs at once and the toast offers Undo.
- Confirm only for a **destructive** flip (disabling a key that is in use, turning off
  something other users rely on): use the shared `oconeco/confirm-dialog` (`confirm-dialog.js`
  with `data-oconeco-confirm="<specific object and consequence>"`), never `hx-confirm`,
  `confirm()`, or `alert()`. Enabling is never destructive.
- Keyboard: Tab to it, Space or Enter flips it; no registry entry unless the row already
  has one.
- Three or more states are not a pill toggle: use a menu or a select.
- **Settings pages** (decided 2026-12-09): use the shared `oconeco/settings :: page(${settings})` / `row(${row})` fragments (`com.oconeco.ui.settings`, `settings.css`, `settings.js`, `SettingUndoTrigger`) — one `oconeco/panel` per settings group, label/control rows,
  autosave per setting, Undo toast via `undo-toast.js`. Booleans are toggles or state pills, never a select plus Save. A Save button
  only for dependent multi-field settings (values valid only together), once per group.
- Markup (the `/admin/ui-kit` page renders it in each state, with and without confirm):

```html
<button type="button" class="badge badge-ok badge-toggle"
        aria-label="Status" aria-pressed="true"
        hx-post="/admin/api-clients/42/status" hx-vals='{"enabled": false}'
        hx-target="this" hx-swap="outerHTML" hx-disabled-elt="this">Enabled</button>
```

**Full by default; rows are one line** (decided 2026-11-19, policy §5):
- Every table is full (settings menu, sort, filters, search, pager, click-to-expand). A
  simple list is a `TableModel` opt-out with a one-line reason; lint counts opt-outs.
- Content never sets the table's width: `width: 100%`, primary column takes the rest, sized
  columns keep their width, others fit content up to a cap (`maxWidthRem`, else 16rem).
  `oconeco/table` does this by default; opt out with `wrapRows(reason)`.
- A collapsed row is **one line**: every text cell `truncate` (+ `min-w-0` on flex
  children), never wrapped or `line-clamp`; fuller text in the hover card.
- The label and the pop-out icon both open the detail page (2026-12-09; the pop-out replaces the
  old trailing ↗, which is retired everywhere): the icon is a real `<a href>` in the narrow last
  column, ~14px, muted until row hover, with a hover card "Open detail page (o)" and an
  `aria-label`; Ctrl/middle-click opens a new tab and a click on it never toggles the row. Rows
  without a detail URL get none. Default glyph: Box arrow (lucide `square-arrow-out-up-right`);
  `/admin/ui-kit` also shows Side panel (`panel-right-open`) and Corners (`maximize-2`) via
  `oconeco/popout :: variants()`. The leading type glyph is the expand
  button (no chevron column; an open row has `aria-expanded` and a left accent border). A click anywhere else
  also expands the row to 3–5 lines, one row open at a time; a click ending a text selection
  does nothing. `e`/F2 expands the row for editing, `x` selects it, Enter opens; Space is unbound. In `oconeco/table` this is built in
  (glyph from `entityIcon(...)`, `detailsPanel(target)` for workspaces); `o` opens the detail
  page. **No "Show all" button or overlay** (retired 2026-12-07): the expanded row shows the
  full content and the fields the row has no column for; nothing more to show = no expand;
  (keys decided 2026-12-09: `x` selects, `e`/F2 expands, Space unbound).
- A hierarchy is a **tree table**, not a separate tree widget: `TableModelBuilder.tree(expandToDepth,
  expandAncestorsOf)` plus `TableRow.depth` on pre-order rows (policy §5 "Tree tables"). Same
  columns; indent + ▸/▾ toggle on the first cell; ←/→ collapse/expand; sorting and paging are off
  (the table says why); for a filter, pass the tree through `TreeRows.keepMatchesWithAncestors`.
  Load `table-tree.js` next to `table-expand.js`.
- Row actions are glyphs in a narrow last column, each with a hover card (name + key) and
  `aria-label`; more than three go in a ⋯ menu. Destructive ones (Delete, Purge, Remove) always carry a word (glyph + word, or in the ⋯ menu), never an icon alone (#343). Badges never wrap: short label or glyph +
  word, full wording in the hover card.
- Columns: pick, and reorder with the move up/down buttons (or Alt+↑/↓), saved as view
  prefs. **No drag reorder, no edge resize** (decided 2026-12-09).
- Build order: one-line rows › expand › dates › glyph actions.
  Every option ships with a `tests/js/specs` browser test.
- Long text: cut off; hover card up to ~a paragraph; full content in the expanded row
  (scrolls inside the panel past ~half its height). Density yields to importance only for named exceptions;
  today one: search/match tables may add **one** full-width snippet line (highlighted).
- Header hover cards (`col.title` → formatted `oconeco/hover-card`, never `title=`, never echoing the
  label) for **every** non-trivial, glyph, domain or pipeline column — including the primary column
  when it carries badges (e.g. `Key-linked`, `Shared`) — explaining what it measures, values, and why
  a cell may be blank; optional collapsible Key/Legend on dense tables with multiple badges/glyphs. A
  near-constant column (Active = Yes) is hidden and becomes a filter defaulting to it.
- Future dates are compact like past ones: `in 3 d`, `in 2 wk`; absolute beyond a month either way. Deadlines: future green
  (`--due-open`), past brown + "closed" (`--due-closed`); never blue or red.
- Per-row notes/verdicts/tags are edited on the row, never in a form above the list.
  Boost · Bury · Note works on hand-selected text and on search highlights (one signal).
  In a workspace with a details panel, a row click loads the panel instead of expanding.
- **Visibility** (private/public) in a table is the shared glyph `Cell.visibility(state)`
  (`oconeco/visibility :: glyph`), not a word: private = lock in `--vis-private` (purple), public =
  globe in plain ink; narrow "Vis" column; the word stays in `aria-label` and sr-only text; display
  only (decided 2026-12-07, #166). The label is in a hover card, never `title=` (changed 2026-12-09).
- **Word clouds** (chip view): three sizes by rank, 12/15/19 px, set by CSS classes
  (`oc-cloud-sm/-md/-lg`), no weight or ink steps inside a size; tooltip `text (count)`;
  the full `view: 'cloud'` keeps the continuous scale; the old `tiers` option is removed (decided 2026-12-07, #168; simplified #395).
- Fact/metadata grids: labels in a ~20% left column on `bg-band`, semibold; values in ink.
  Long text fields: label above, text fills the width, plain ink on surface, matches
  highlighted. Main/rail about 2/3 : 1/3 on `lg`+, stacked below.

Target shape, once built: the controller builds a `TableModel` with a Kotlin builder
and the template calls `oconeco/table :: table(${table})` (shipped; corpusminder uses it on
every list page). Hand-written tables must still meet rules 1–12.

**Sub-tables** (a list inside a detail page): any list that can grow past its default size
is a real table, never a silent "first N".
- **Default 20 rows for main-column tables, 10 rows for side-card / right-rail tables** (decided 2026-12-12, #272).
  Scrolls inside its `oconeco/panel` via default `panelfit` + `resize-y` with a sticky header and a pager at the
  bottom (also at the top on wide tables where space allows); **do not hardcode small `boundedHeight(N)` values (such as `28rem`) on main tables**.
- Sortable headers, a search-as-you-type box on the panel header (`delay:300ms`), and filter
  chips only for columns with a few values.
- Its URL params carry a prefix via `@Qualifier("x") Pageable` (`x_page`, `x_size`,
  `x_sort`, `x_q`, `x_view`).
- Alternate views (fat/thin, table/tree) are a header toggle, saved as a view pref.
- A row click or the leading glyph expands it (more fields and a preview); the label link or
  Enter opens the detail page.
- Pipeline stages show as compact glyphs. The cell is empty when the stage hasn't run, and
  the last-run date goes in the hover card.

## Long-running job status (policy §5, decided 2026-11-28, oconeco-ui#72)

Never show a bare state word ("RUNNING") for a job that can take more than a few seconds.
Build a `com.oconeco.ui.job.JobProgress` in the controller and render
`oconeco/job-progress :: jobProgress('job-<id>', ${job})`; the poll endpoint returns that same
fragment. Don't hand-write the markup or the percent/rate/ETA arithmetic.
- **Running:** `n of N (pct%)` + bar, succeeded/failed/skipped where the backend has them, the
  stage label, elapsed, rate (items/min), ETA, and "last checked HH:mm:ss".
- **Stall warning** when the count hasn't moved for 2 min (`stallAfter`). Keep `lastProgressAt`
  on the job record (when `done` last changed), not on the poll.
- **Unknown total:** pass `total = null`; you get the count but no percent or ETA.
- **Inside another page's row or panel:** render `oconeco/job-progress :: jobProgressCompact(id, job)` (one line + thin bar, about a quarter of the height); optional `stopUrl`, `detailsHref`, `waitingText`, `startedBy` on the `JobProgress`.
- **Finished:** duration, outcome counts, error summary if failed (`errorSummary`), a link to the
  results (`resultsHref`). The terminal render has no `hx-trigger`, so polling stops by itself.
- **Poll every 5 s** (`pollSeconds`); don't write your own `hx-trigger`.


## Waiting on an agent or an LLM (policy §5, decided 2026-12-09, oconeco-ui#204)

Ask, Discover RAG/Chat and agent sessions use `oconeco/working :: indicator('<id>')` (JS `working.js`,
CSS `working.css`), never a small muted status line and never `job-progress`. Put it at the
**top** of the answer area.
- `var w = OconecoWorking.mount(el, {onStop: cancel}); w.start('Searching your corpora');
  w.step('Reading 6 documents', {n: 2, of: 5}); w.beat()` on each token; `w.done()` / `w.hide()`.
- Shows: accent glyph, current step in ink, `n of N` when known, elapsed seconds, Stop (only when
  `onStop` is given; Esc stops a running answer before it closes the panel).
- **No event for 20 s:** keeps the current step and adds the stall text, "Reading 6 documents · still waiting on the model (2 of 5), 34 s" (no step: "still waiting on the model, 34 s"), in the `--warn` tone; any `step` or `beat` clears it.
- **`job-progress` vs `working`:** polled server job with counts, rate and ETA is `job-progress`; one
  in-flight call with browser-side events and an unknown total is `working`. Never both.
- Reduced motion: still glyph, seconds keep counting. Only the step text is the live region.

## Attached-items pages (policy §5, proposed 2026-12-10, oconeco-ui#230)

A page of "what is switched on for this owner" + add one + what is running (corpusminder's per-corpus
lens page). Order: attached table, add picker, runs panel; one `oconeco/panel` each. Markup and
Kotlin calls: `docs/oconeco-ui-lib.md` "Attached items, add one, run status".
- **Layout:** one column (table, picker, runs) below `lg`; from `lg` up two columns with `oconeco/split :: handle(id, 67)`
  (required on all right-rail supporting-cards pages across all apps, decided 2026-12-12, #272; saved in
  `PanelState.widthPct`): table ~2/3 left (`data-oc-split-start`), picker + runs stacked ~1/3 right (`lg:flex-1`).
- **Short table:** fills its column; only the name column takes slack (every other column has a
  `widthRem`); blank space below one row is fine, never pad or `min-h-*`.
- **Never** a solid `btn-primary` per row.
- **Table:** standard in-place `oconeco/table`, sortable columns, name linked, then state, last run,
  counts, actions last. Name and state/outcome cells are **full ink** (every cell is `text-ink` by
  default since #242; no `Cell.html` wrapper needed for contrast). Off = neutral state pill, sorted after the on
  ones; never `opacity`, a literal grey or muted ink.
- **Actions:** one primary `btn-secondary text-xs` (Run), at most one `btn-quiet` (Switch off).
  Reversible = at once + Undo; destructive = the shared `<dialog>`.
- **Add one:** a single search-as-you-type picker, not a column of "Activate" buttons. Only
  unattached, caller-visible items (hidden never listed); 8 shown before typing; picking POSTs and
  swaps the table (never a GET with side effects). No lib pick mode yet: render candidates like
  `mini-table`'s search-as-add rows.
- **Runs panel:** running `oconeco/job-progress` blocks first, then the last 5 finished runs in a
  small table. Polls only while a run is running (blocks stop themselves; a run's end sends one
  `HX-Trigger` that refreshes the recent table); idle panel has no `hx-trigger`.

## Detail and edit pages

**Layout** (policy §5 "Detail pages"; corpusminder question #1476 and corpus #1492 are the
reference pages):
- **Header panel:** a band with the type label, badges, source/owner, "edited …" and the
  actions on the right (primary › secondary › quiet › danger › ☰). Below it go the title
  (20px; the breadcrumb ends with the id), the description (80ch) and **one label/value grid
  of every scalar fact**, two pairs per row when wide.
- **A wide main column** (contents, threads, jobs) plus **a narrow supporting-cards rail** (settings,
  sharing, links, launch actions), **always separated by `oconeco/split :: handle(id, defaultPct)`**
  (required on all right-rail pages across all apps, #272; saved in `PanelState.widthPct`), stacking below `lg`.
  A list-member entity can add a `?layout=triage` toggle with a sibling column and `j`/`k`.
- **Panels:** every card is an `oconeco/panel` (collapses; viewport-fit and vertical `resize-y` both on by default), bordered, with the same thin `bg-band` header (16px bold title). Empty panels start collapsed
  (`panelopen` with `defaultOpen=false`); a saved open/closed state always wins. At most one composer is open by default.
- **Panel behaviour** (2026-12-07): resizing a panel resizes its table/list (content fills the
  body, scrolls inside with a sticky header; never blank space below or clipped rows); a click
  anywhere on the header band folds it (controls in the band keep their own click); every
  panel title has a hover card (`help`) saying what the card is for, replacing the muted
  explanation line above it.
- **Panel height & resize defaults** (2026-12-09 #194; ON by default 2026-12-12 #272): every `oconeco/panel`
  enables `data-fit-viewport="true"` and `resize-y overflow-auto` by default, opening at its content's natural
  height capped at 95% of the window (`100dvh`, minus a pinned header) while the first `data-fill` table/tree
  panel stops at ~90% of the space below its top (so a 20-row table card opens tall enough without cramped
  internal scrolling when the viewport allows). A dragged or saved height (`PanelState.heightPx`) always wins;
  the automatic height is never saved. Opt out with `resize-none` in `bodyClass` for fixed fact blocks /
  one-line forms (`resizable: false`; add `fit: false` if viewport-fit must be off). Do not set small `boundedHeight(N)`
  caps (such as `28rem`) on main tables.
- **Supported browsers** (2026-12-09, #194): recent Firefox and Chrome only; test both.
- **Tooltips** are always explanatory, formatted HTML `oconeco/hover-card` popovers (hover ~400ms,
  focus, `i`), never `title=`: they show on keyboard and touch, support headings, short paragraphs,
  `<dl>`/bullet lists, `<kbd>` and links, and must explain meaning (never merely echo the visible label).
- **Find / Discover / Ask, not "Search"** (decided 2026-12-19, `UI-GEN-14`, oconeco-ui#309): on user-facing buttons, tabs, menu entries and page titles, **Find** = things already in the app,
  **Discover** = new material from outside (web, source APIs, uncollected documents), **Ask** = an LLM answer with citations. Never "Search" there. Allowed: the placeholder
  "Find, discover or ask…" and technical/admin surfaces where it is the precise term (Solr, Search Workbench, search engines, admin settings). Do not mass-rename: change a label when you
  touch its page anyway (the palette is oconeco-ui#308).
- **Active tabs & segmented controls** (decided 2026-12-20, `UI-GEN-13`, `oconeco/tabs` + `com.oconeco.ui.tabs.TabStripModel` + `tabs.js`): active tabs use a solid
  high-contrast fill (`bg-accent text-accent-ink font-semibold`, ≥ 3:1 contrast against the tab strip)
  and clickable inactive tabs use full `text-ink` — never `bg-surface` vs `bg-surface-2` + a thin
  border hairline, and never `text-ink-muted` on clickable tabs. Multi-tab pages support `?tab=<key>`
  (shareable URL deep-link) which always wins over the viewer's server-side remembered last tab on load
  (P7); in-page button strips use `role="tablist"`/`role="tab"`/`aria-selected` with `←`/`→` roving-tabindex
  navigation, while full-page link strips render `<nav data-oconeco-tabs>` with plain links and
  `aria-current="page"` (mixed strips wrap a `role="tablist"` for buttons and a sibling `<nav>` for links
  inside `<div id="...-bar">`).
- **Fact grid uses the width:** 2–4 pairs per row, only the label column tinted, no coloured
  box around the grid. **Delete** is the quiet last action in the header band (muted `--bad`
  glyph or ghost button with the word "Delete", Undo toast), never a filled red button at the foot of the page.
  **Every button is `oconeco/button`**; no raw browser-blue buttons.
- **Basic / Advanced view** (2026-12-04, oconeco-ui#142): mark advanced panels with `panelview(..., advanced, count)` and put
  `oconeco/view-mode :: viewMode(pageType)` in the header (key `v`); Basic hides them and says "Advanced view: N items" when they hold data. Saved per user per page type.
- **`whitespace-pre*` goes on the text leaf, never on a container with child tags** (`<span class="whitespace-pre-wrap" th:text>`, not the `<dd>` around `<a>`/`<code>`): template newlines render as giant rows. `<pre>` is exempt; opt out with `data-allow-pre-children="<reason>"`. CI check: `tests/templates` (oconeco-ui#160).
- **Action lists** are rows with a cost tag (free · LLM $ · local LLM · eval), never a
  button wall.
- **Links:** underline only in running text. Elsewhere use the accent colour; in a table
  the label link opens and a row click (or the leading glyph) expands.
- Every `hx-*` region has an indicator and an inline error with Retry.

- **One field fragment per field** (`ui/field`; today corpusminder's `fragments/ui/field :: field(f)`) (label, value, edit control, save-status slot), reused
  on detail pages, inline row edits and create/edit pages. Create and edit share one
  template.
- **Edit in place with autosave:** blur or Enter sends `PATCH /x/{id}/field/{field}`
  (one field per request), through one shared editable-field definition, never a
  per-controller `when` block.
  Validation fails with 422 and the re-rendered field. A conflict fails with 409 via
  `@Version`.
- **Forms (oconeco-ui#262):** create/edit forms use `ui-form-grid` (2 columns at `md`+, 1 on phones; `ui-field-wide` spans
  both). `<form data-form-validate>` validates on blur and submit with inline `text-bad` text; the top banner
  (`form-kit :: formSummary()`) shows only when 2+ fields fail, with a jump link per field. `data-dirty-guard` warns before
  leaving unsaved edits and clears on submit. Autosaved fields sit in `<div id data-autosave>` with
  `form-kit :: saveStatus(name)`: Saving… / Saved ✓ / Save failed — Retry (422 = Not saved, no Retry), `aria-live="polite"`.
  A failed field save shows that slot only; the panel error card from `htmx-resilience.js` is for whole panels (`data-no-error-card` keeps them apart).
- **Feedback stays quiet:** a per-field "saved ✓". Toasts only for deletes and bulk
  actions, and those toasts include Undo.
- **Undo/redo** runs off a server-side change ledger,
  `edit_event(entity_type, entity_id, field, old_value, new_value, user_id, group_id, at)`.
  Each user can undo back through the larger of their last 50 groups or last 24 hours (nightly purge), and it survives reload. It covers field
  edits, soft deletes and bulk actions. It doesn't cover creates (archive those
  instead) or anything outward-facing.
  It is its own small table; never drive undo from a whole-row audit/trigger
  history table (corpusminder's `searchable_entity_change_history` stays admin-only).
- **Deletes are soft** where the entity allows it. Never use `hx-confirm`, `confirm()`, or
  `alert()`; use undo for reversible actions, or `oconeco/confirm-dialog` (`data-oconeco-confirm`)
  for irreversible or outward-facing actions (hard purge, sending email, publishing) and for
  restarting or redeploying an app (#381).

## Keyboard

- **One registry, `keymap.js`** (tinykeys). Pages register `(id, scope, keys, label,
  handler)`. Never add a raw `addEventListener('keydown')`. The `?` overlay and the
  `<kbd>` hints on buttons are generated from the registry.
- **Bindings are remappable per user**, stored server-side, with a profile suggested
  from browser + OS.
- **The default profile never uses modifier+digit.** Ctrl+1–8 switch tabs in Chrome;
  Firefox on Linux uses Alt+1–8. Also avoid Alt+letter (browser menus), Ctrl+L (address
  bar), Ctrl+Q (quits Firefox on Linux), and Ctrl+W/T/N/Tab.
- Single-letter keys never fire while focus is in an input.
- **Global keys:** `/` opens the omnibar (always), Ctrl+/ focuses the page's own search
  box (`table-search.focus`), `?` shows the shortcut list, Ctrl+K opens the omnibar in Command mode (in a Heuresis app:
  on the last-used tab, see "Omnibar"), Ctrl+J
  opens it in Ask mode, `g` + letter goes to a place, Ctrl+Z / Ctrl+Shift+Z undo/redo
  (outside text fields), and Esc closes the top layer innermost-first (suggestion list / popover → omnibar/dialog → field edit → expanded row; never navigates).
- **Table keys:** ↑↓ or `j`/`k` move the cursor, Enter opens (Ctrl+Enter in a new
  tab), `e`/F2 expands for editing, `x` selects (Shift+↑↓ extends; Space is unbound), `[` `]` page (the lib's `table-expand.js` wires them for the focused table, else `data-default-table`, else the page's only paged table), `f` toggles
  filters, `i` shows the hover card.
- **Several tables on one page:** `j`/`k` work with nothing focused (the first row of the first
  visible table, or the table whose id is in `data-default-table` on `<main>`; arrows keep
  scrolling). `j` at a table's last row continues on the next visible table, `k` at the first row
  goes back; a table opts out with `data-cursor-wrap="stop"`. Tables in a folded panel are skipped.
  From a panel with no table, `j` enters the first visible row of the next table down and `k` the last
  row of the table above (nothing that way: no move); on a page with exactly one visible table, `j`/`k`
  from such a panel enter its first row whichever side it is on.
  Enter, `e` and `o` still need a row focused.
- **Panel keys (scope `panel`):** Shift+J / Shift+K jump to the next / previous panel header
  (scrolled into view, focus ring on its chevron), `z` folds or unfolds the panel holding focus.
  Shift+J/K, not `]p`/`[p`, so no key sequence starts with the pager's `]`/`[`.
  `j` on a panel header enters that panel's first visible table; on a **folded** panel's header it does
  nothing (it never jumps to another panel's table), so press `z` to unfold, then `j`.
- **Editing keys:** Tab saves and moves on, Ctrl+S saves now, Ctrl+Enter submits.
- Leave Ctrl+F to the browser.

## Omnibar

- **Heuresis (decided 2026-12-01, policy §7; opt-in with the `heuresis` feature word):** the omnibar
  is a floating, non-modal, draggable, resizable `<dialog>` with tabs (All, Places, Content,
  Web, Ask, Glossary; an app shows the tabs whose feature word it has). The header input is a
  launcher only. On 2+-char queries, All always lists every opted-in group in fixed order (Places & Content records, top 3 Documents with a 1.5 s cap and "More documents" link to Content, top 1–2 Glossary entries, and explicit Ask/Web tab-switch rows; empty groups omitted) and never runs Ask or Web by itself (#321). Ctrl+K reopens the last tab; Alt+←/→ switch tabs (shadows browser Back/Forward only while the dialog is open; accepted 2026-12-09);
  Tab moves focus; `=` starts a Glossary lookup. Box and last tab saved as `PanelState` fields. The
  "Search in" row (per-person record kinds, `Alt+Down`) and the Web hand-off row are in policy §7.
  The bullets below describe apps not yet opted in. Retire them once corpusminder and fand-app both use Heuresis (decided 2026-12-09).
- **Ask opens on a full page by default** (decided 2026-12-09): `/ask/{sessionId}` shows the question, the streamed answer, a follow-up box (same session) and a chip back to the page it was asked from. Per-user setting "Ask opens in: Full page / Side panel" (`PanelState.askIn`, panel id `heuresis`). The side panel has a "Full page" button that moves the same session over without re-asking. The app renders `<meta name="oconeco-ask-page-url" content="/ask/{sessionId}">` and `<meta name="oconeco-ask-open-in">`; without the first meta Ask stays a side panel.
- **Ask answers render markdown** (#249): load `js/markdown-lite.js` before `command-palette.js` and `ask-page.js`; a "Markdown: on/off" button on the panel and the page flips it (`PanelState.askMarkdown`, saved like `askIn`; render `<meta name="oconeco-ask-markdown" content="on|off">`). Model text is never put in `innerHTML`; only http(s) and site-relative links are links.
- **One input, three modes:** Command, Search, Ask. A chip shows the current mode.
- `/` opens it in auto mode. Ctrl+K and Ctrl+J freeze the mode until it's dismissed.
- Typing `>`, `?` or `#` as the first character freezes Command, Ask or Search.
- In auto mode a browser-side rules classifier picks the mode (under 1ms).
- Learned or hosted classifiers are shelved. A future local model would sit behind a
  server-side `QueryIntentClassifier`, never on the keystroke path.
- When opened empty, the first item is "Resume: <last thing>".
- In corpusminder, the omnibar reads the menu registry (#875) and extends the Ctrl+K
  palette (#876). Don't build a second registry.

## Menu entries and the Ctrl-K palette (policy §8 "Navigation registry and the palette")

Adding or moving a page? Its menu entry and its Ctrl-K entry are the same registry row.

- **One registry per app** feeds the sidebar and the palette endpoint (fand-app
  `NavRegistry`, corpusminder `nav_entries`). Never add a second hand-written list, a
  palette seed row for a page the registry covers, or a palette that scrapes the rendered
  sidebar (SAMlytics and civicstrata do today; their issues replace it).
- **Every entry has a one-line `description` and `keywords`:** the words people type
  (verbs, nouns, abbreviations, old names). `paletteLabel` where two labels collide.
- **Roles live in the registry,** read from one viewer object by both surfaces; no
  `sec:authorize` on a nav link. A link must never be shown to a role whose URL returns 403.
- **A new full-page `GET` route** is a registry row or a commented allowlist entry in the
  coverage test (corpusminder's `NavEntryCoverageTest` is the model).
- **Matching:** every typed word must match; label beats keywords beats description;
  word prefix and substring both count. Reference: fand-app `score()`. Don't write another.
- **Page actions (decided 2026-11-30):** a named job button (Refresh All, Run check now,
  Suggest refactor) gets a `kind=ACTION` registry row with `parentName`, `route`, `highlight`
  (the button id) and an optional `requires` hint. Ctrl-K lists it under "Actions"; Enter opens
  `route?ocHighlight=<id>` and `highlight.js` outlines the button (help me find). The palette
  never runs it. Per-row, destructive and Save-style buttons never go in. Give the button a
  stable id and the Focused/Complete "Complete" control `data-oc-nav-complete`.
- Ctrl-K goes through `keymap.js`, not a private `keydown` listener.

## App chrome (every app)

- **Header, 44px:** logo (always goes home) · app name · breadcrumb · omnibar ·
  notifications · profile menu.
- **Header pinning (experiment, oconeco-ui#197; the default stays "Always pinned" until the operator picks):** the header is marked `data-site-header`, and a per-user choice sets `<html data-header="always|scroll|large">`: Always pinned (today), Scrolls away (never pinned; on a phone it scrolls off and slides back on a scroll up), Pinned on large (pinned at `lg`+, hides on scroll down below `lg`). Picker: `oconeco/header-pin :: picker` beside the theme picker; each app's `/admin/ui-kit` should show it. Details: `docs/oconeco-ui-lib.md`, "Header pinning".
- "Resume" is a link beside the logo, not the logo's behaviour.
- The breadcrumb replaces the duplicate in-page title: one title per page.
- **Profile menu, in order:** Signed in as (name, roles, provider) · Settings ·
  Keyboard shortcuts · Help (the app's "Using <app>" forum) · About · Theme · Log out.
- **About:** visible to every signed-in user. App, version, git commit, build time,
  start time and environment, from `BuildProperties`/`GitProperties`.
- **Sidebar command button:** bottom of the sidebar, directly above the
  Focused/Complete toggle. A box-shaped *button* (never a second input) with
  placeholder "Go to page or action…", a `Ctrl K` hint and the tooltip "Search for
  pages, actions and menu options (Ctrl+K)". It opens the omnibar frozen to Command
  mode. Never label a Command-mode trigger plain "Search"; that word belongs to the
  header omnibar. An app without a palette builds one first.
- **The frame:** the left menu and header are one frame, in one colour (or only the menu coloured, with a light header). Never two different strong colours.
- **Favicon:** each app has its own (shape + palette colour: corpusminder square with tri-band, fand-app circle, SAMlytics hexagon, civicstrata shield), SVG + ICO + apple-touch, linked from every layout and the login page (oconeco-ui#117).
- A footer is optional. If there is one, keep it small and plain, with no colour of its own.
- **No right-hand menu.** The right column is an optional details panel that belongs to the page and can close; it is never the only way to reach a place.
- **Collapse and focus (oconeco-ui#196, #273, `oconeco/frame`):** the left menu collapses to a ~4rem icon rail (button at the menu bottom, `Ctrl+\`); each item shows its label in a hover card, never `title=`. Focus mode (`Ctrl+Shift+\`, header Focus button) hides the menu **and** the right helper/details rail (expanding `oconeco/split` and CSS Grid main columns to 100%, and visually folding any `[data-focus-collapse]` auxiliary panel without overwriting its saved state); a second press restores the prior frame; **Esc never exits it**. Pages always load in full view (never sticky focus across reloads). Mark full-page detail links `data-frame-focus-on="drill"`, HTMX/in-page row or node triggers (or containers) `data-frame-focus-on="select"`, and optional work containers `data-frame-focus-on="work"` (use `data-frame-no-focus` on inline checkboxes/actions). The **Auto focus** selector (`off` default / `narrow` <1100 px / `always` lg+) saves per user. Menu is `data-frame="sidebar"`, right rail `data-frame="details"`, items `data-frame-item` with `data-frame-label`; load `frame.css` and `frame.js`, render `oc-frame-collapsed` on `<html>` from `FrameState.htmlClass(panelStates)`. `lg`+ only; prefs live in the panel-prefs store (`frame.sidebar`, `frame.autofocus`, `frame.autofocus.always`), never `localStorage`.
- **List + details placement (oconeco-ui#273, `oconeco/master-detail`):** in focus mode at `xl`+ the list card and the details card sit side by side with an `oconeco/split` handle; in normal view and below `xl` the details stack under the list. Write the row as an `oconeco/split` row with `data-oc-md` and `data-oc-md-placement` (copy the shape from the fragment comment), put `master-detail :: toggle(id)` in the details card's band, and load `master-detail.css` and `master-detail.js`. The card stays put in the DOM, so HTMX-loaded details survive; placement (`PanelState.placement`, `next-to`/`below`) and width are saved per user on the server, never `localStorage`. `Alt+Shift+\` flips it in focus mode (`md.placement`).

## Colour and themes

- **Every app:** coloured left menu (medium to dark), lightly tinted main area in the same
  colour family (never plain white), omnibar top-centre, Focused/Complete toggle. Bold enough
  to show hierarchy, not "airy". Base colours: corpusminder Charcoal + green/blue/gold
  tri-band, fand-app green, civicstrata blue, SAMlytics teal with a dark teal menu, spring-search-tempo slate/indigo (see
  `docs/app-palettes.md`).
- **Region borders use the region token** (`--line`, a bare `border`: ≥ 3:1 on page and panel); never lighten borders, labels or fills below the token values to look cleaner. The one quiet line is the row divider inside a table: `divide-hairline` / `border-hairline`. CI checks every theme (`tests/colour/theme-borders.test.mjs`, oconeco-ui#207).
- **Text and hierarchy (#242):** content (table cells, values, names, counts, anything stating a status) is `text-ink`; `text-ink-muted` is only for secondary metadata (created date, id, footnote, hint), never for content, status or "off". Panel/section titles are `text-base font-bold text-ink` (the `oconeco/panel` default); column headers stay small semibold `text-label`. A tinted fill (`--band`, `--surface-2`, `--accent-soft`, `--*-soft`) sits behind a region that keeps its own `--line` border, carries `--ink` text, and is never stacked on another pale tint or written as a literal palette colour (`bg-indigo-600`, `bg-yellow-100`). CI renders a table and a panel in every theme and fails on content text < 7:1, muted/status text < 4.5:1, panel edge < 3:1, a title that is not bold and 1.1x the body size, or page, card header band and card closer than 1.18:1 / 1.40:1 in a light theme (`tests/js/specs/washed-out.spec.js`; thresholds in policy P3).
- Dark mode and named themes are coming, so **every colour is a token**: CSS variables
  (`--surface`, `--ink`, `--line`, `--accent`, `--ok/--warn/--bad`) mapped to utilities
  with `@theme inline` in the app's entry CSS (Tailwind 4; no `tailwind.config.js`). Use `bg-surface`, `text-ink` and `bg-accent`, **never literal
  colours** (`bg-white`, `text-gray-700`, `bg-indigo-600`).
- A theme is a `[data-theme="…"]` block set on `<html>` from the user's setting, falling
  back to the app's default theme (the lib does not read `prefers-color-scheme`). daisyUI themes are acceptable if the app
  adopts daisyUI.
- **Gold/amber:** mid-tone gold with dark text, or gold as the highlight on a dark or light frame. Never gold text on a light page. Every text/fill pair reaches 4.5:1. **Themes live only in `oconeco-ui-lib`** (`themes.css`, `OconEcoThemes`, the `oconeco/theme-picker` fragment); never copy token blocks into an app (oconeco-ui#7).
- **Colour meanings (decided 2026-11-08, policy section 3):** when a colour means several things, precedence is **app frame identity › action accent › status (`--ok/--warn/--bad`) › category (`--ent-*`, section colours)**; the lower meaning must stay distinguishable. E.g. a green `--ok` badge on a green-framed page is not the frame green (fand-app uses a teal-leaning `--ok`), and `--warn` is never gold where gold is a category. Status always carries a word or glyph too. Data and check: `tests/colour/`.
- **Record kinds (decided 2026-12-10, oconeco-ui#234):** every kind of record (15: Places forum, corpus, topic, hierarchy, desk, collection, vocabulary; Content document, question, answer, comment, item, concept, term, web) has one `--kind-<key>` / `--kind-<key>-bg` token pair and one icon. Draw it with `Cell.recordKind(type, aliases)`, `oconeco/type-chip :: chip(...)` or `OconecoTypeChip.chip(...)`; never pick a colour or icon for a record kind yourself. Places are cool hues with square-ish chips, Content warm hues with pill chips; the icon and label always accompany the colour. The app maps its own `type` keys with aliases; an unknown key is a neutral chip. Not the `--type-*` tokens (document content type). `docs/oconeco-ui-lib.md` "Record kinds".
- **Display taxonomy (adopted 2026-11-08, oconeco-ui#4; opt-in):** exploratory containers get a dashed border, origin is a hue plus glyph and words (Detailed mode and drill-down only), power-user content gets a lock chip. Never colour-only. Class names, Clean/Detailed, the toggle and the token dependency are in `reference/display-taxonomy.md` (shipped next to this file; `docs/` is not in worker containers). **Use `oc-standing-exploratory` / `panel :: panelcue` only where an app has a real official-versus-exploratory distinction** (today fand-app; SAMlytics candidates next). Unmarked panels count as official, and an app without that distinction adds nothing and pays nothing. The app must also render `data-display` on `<body>` on load; the control only reacts to changes.
- **Accents:** one per theme, as that theme's `--accent`; each app's default theme is in `reference/app-palettes.md`. Shared
  by buttons, links, focus rings and the selected row.
- **Type scale (px, never pt; changed 2026-12-29, #381):** body 15px (= 11.25pt), tables at least 14px, labels and meta at least 12px, section heads 16px, page title 20px. Nothing larger on working pages. The search home page is exempt from the density rules: it is meant to have white space.
- **Reading mode** (public site, forum, briefs, About pages) uses a different scale: `reference/reading-mode.md`.
- Native `<dialog>` and `popover` (`oconeco/hover-card`) for modals, menus and formatted HTML tooltips. No Alpine and no cross-app JS tooltip library (Tippy stays out of `oconeco-ui-lib`).
- **No `dark:` variant**: themes swap tokens, templates never branch on dark mode. Opacity
  modifiers on tokens (`bg-ink/10`) work in Tailwind 4; in a v3 app they silently do nothing.

## Thymeleaf, HTMX, Kotlin

- **Templates get view models**: Kotlin data classes or projections, never JPA
  entities. This removes lazy-loading failures instead of working around them.
- **Page and partials share one file.** An HTMX endpoint returns a named fragment of
  its own page (`"concepts/list :: rows"`).
- Use **htmx-spring-boot** (`@HxRequest`, `HtmxResponse`) rather than reading headers
  by hand. With `hx-boost`, only return a fragment when `HX-Request` is set and
  `HX-Boosted` isn't. For an in-place table, also require `HX-History-Restore-Request`
  to be absent (Back/Forward cache misses send `HX-Request` too) and send `Vary` on all three headers;
  `TableFragmentRequest.wantsFragment` does both.
- **Trailing slashes:** `/x/` 308-redirects to `/x` via `TrailingSlashConfig`
  (`UrlHandlerFilter`, ordered ahead of Spring Security). The slash-free URL is
  canonical; never declare a route ending in `/`, and never rewrite the path in place.
- **HTMX 2, vendored** (no CDN script tags). All JS initialises in
  `htmx.onLoad(el => …)`, scoped to the swapped element. No inline `<script>`; use
  modules.
- Server-to-client events go in `HX-Trigger` (`entitySaved`, `toast`).
- Use `hx-indicator` on the loading region and `hx-disabled-elt` on submit.
- **Click feedback is global**: the layout loads `oconeco/js/click-feedback.js` and
  `oconeco/css/click-feedback.css`, which put a top progress bar and a busy state
  (`aria-busy`, `htmx-request`) on every same-origin link click, form submit and htmx request
  after 150 ms. Never add a per-link `onclick` or a per-button `hx-indicator` for this; opt a
  background element out with `data-no-progress` (polls using `every` are skipped already).
  Details: `docs/oconeco-ui-lib.md`, "Click feedback".
- After a swap, `autofocus` the intended element. Status text goes in `aria-live`.
- Each app has an **`/admin/ui-kit`** page rendering every component in every state
  (including the state pill: on, off, busy and destructive-confirm).
  Copy markup from it, and render-test it.
- **CI template & JS policy linters (ratchet-only; legacy debt passes, new drift fails):**
  - **Diff-scoped `parse5` AST ratchet (`tests/templates/check.mjs --base <ref>`, oconeco-ui#160, #265):** blocks newly added/modified lines with `whitespace-pre-children`, `no-title-attr` (outside `<title>`/`<abbr>`), `no-thyme-if-replace-combo` (`th:if`/`th:unless` + `th:replace` on one tag), `a11y-button-name` (unnamed icon buttons), `no-interactive-in-tooltip` (links/buttons inside `role="tooltip"`), `no-native-confirm` (`hx-confirm`, and bare or `window.`/`globalThis.`/`self.` `confirm()`/`alert()` in handlers, `<script>`, and `.js`), `no-literal-colour` (Tailwind palette literals + `dark:*`), `no-hand-filter-form` (GET filter form outside `oconeco/filters :: panel`, UI-FLT-01), `no-raw-button` (padded and bordered/filled `<button>` without `btn-*`, UI-DET-07), and `no-plain-post-row-form` (`method="post"` form without `hx-post`/`hx-put`/`hx-patch`/`hx-delete` in a table cell or `row-actions`, P6). Opt out on a real exception with a reasoned inline comment `<!-- ui-lint-ignore: <rule-id> <reason> -->` (or `--allowlist <file>`). Drop-in GitHub Actions step for apps pinning `oconeco-ui/`:
    ```yaml
    - run: npm --prefix oconeco-ui/tests/templates ci
    - run: node oconeco-ui/tests/templates/check.mjs --base "origin/${{ github.base_ref || 'main' }}" src/main/resources/templates src/main/resources/static/js
    ```
  - **Shared metric baseline ratchet (`scripts/ui-lint-metrics.sh`, oconeco-ui#282):** tracks eight count-based metrics (`filter_button`, `title_attr`, palette-aware `gold_text`, `hand_filter_form`, `page_size_select`, `long_ago_date`, `muted_td`, `small_title`) alongside app-local grep ratchets (`<table>`, inline `<script>`, `p-6`, stray `keydown`, CDN script tags, hand-built cards). Kept untouched until `check.mjs` reaches full metric parity.
  - **Edit-time reminder hook (`skill/hooks/template-edit-reminder.sh`):** prints the top-rules card whenever `templates/**/*.html` is edited; see `docs/oconeco-ui-lib.md` "Template & UI policy AST linter" and "Template guardrails".

## HTMX resilience (policy §9, oconeco-ui#264)

Load `oconeco/css/htmx-resilience.css` and `oconeco/js/htmx-resilience.js` once in the layout alongside `click-feedback` (and `toast.js`); the script guards against double loading and tears down timers/state on `htmx:beforeCleanupElement`.

Also load `oconeco/css/request-notice.css` and `oconeco/js/request-notice.js` once, early, for the page-wide "Can't reach the server" / "You're signed out" notice (oconeco-ui#417; see `docs/oconeco-ui-lib.md` "Request notice"). A component that shows its own error adds `data-no-request-notice` (htmx) or `oconecoNotice: false` (fetch). The server must answer a signed-out background request with 401, not a redirect to login.

- **Slow-swap dimming:** HTMX swaps targeting a table, panel, or container that run past ~350 ms dim existing content to 60% opacity (`.oc-swap-dimmed`) with `aria-busy="true"` and zero layout collapse. Do not add a new loading spinner or fight `click-feedback` over `aria-busy`. Opt out with `data-no-dim` or `data-no-resilience` (`every` polls are skipped).
- **Inline panel error + Retry:** fragment/panel failures (`htmx:responseError`, `htmx:sendError`, `htmx:timeout`) render a compact `--bad`/`--bad-soft` inline error box (`role="alert"`) inside the panel (or before `<table>` when targeting `<tbody>`) with one plain-language sentence (never raw JSON), a copyable error code/timestamp, and **Retry**. Retry replays `GET` automatically; for non-`GET` methods it re-triggers the original element so confirmation still applies. Swapped 422 validation fragments are preserved; opt out with `data-no-error-card` or `data-no-resilience`.
- **Optimistic toggles:** mark boolean state pills (`aria-pressed`), switches (`aria-checked`), or checkboxes with `data-optimistic-toggle` (optional `data-on-label` / `data-off-label`, `data-on-class` / `data-off-class`, `data-error-message`). They flip immediately on click and roll back automatically with `window.toast.error(...)` on failure.
- **Optimistic pills, quick double clicks:** the pill flips at once and a second quick click cancels the first request, but the server may already have handled it, so a "flip it" endpoint under `hx-sync="this:replace"` can leave the pill opposite to the stored value (measured: pill On, server Off). Pick one: (a) keep the default sync (requests queue and each flip lands); (b) post the wanted value, not "flip it", e.g. `hx-vals="js:{on: document.getElementById('digest-pill').getAttribute('aria-pressed') !== 'true'}"` with an endpoint that stores `on` (a repeated request is then harmless, so `this:replace` is safe); or (c) swap in the server's state (no `data-optimistic-toggle`). Checkboxes already send their own value, so they are safe either way.

  ```html
  <!-- Explicit value: the pill asks for the opposite of what it shows when clicked. -->
  <button id="digest-pill" type="button" class="ui-badge ui-badge-neutral"
          aria-pressed="false" data-optimistic-toggle
          hx-post="/settings/digest" hx-swap="none"
          hx-sync="this:replace"
          hx-vals="js:{on: document.getElementById('digest-pill').getAttribute('aria-pressed') !== 'true'}">Off</button>
  ```
- Theme tokens only; respects `prefers-reduced-motion`. Details: `docs/oconeco-ui-lib.md`, "HTMX resilience".

## Checklist for any UI change

- [ ] Primary field first and linked; no id column; hover card (or a follow-up noted)
- [ ] `page`/`size`/`sort=field,dir` via `Pageable` (default **20** main tables, **10** side-card/rail tables); pager at the bottom, also at the top on wide tables where space allows; URL keeps state
- [ ] Filtered item count at the bottom always ("0 items" when empty); at the top too on `xl`+ with 6+ content columns
- [ ] Sortable headers; filter panel with count; debounced search; useful empty state
- [ ] Every titled card is an `oconeco/panel` (`box` with viewport-fit + `resize-y` on by default; opt out with `resizable: false` only when content cannot grow; no small `boundedHeight(28)` on main tables)
- [ ] Every page with a right-hand supporting-cards rail uses `oconeco/split :: handle(id, defaultPct)` (saved in `PanelState.widthPct`)
- [ ] Dragging a panel taller/shorter shows more/fewer rows; header band click folds it; title has a hover card
- [ ] No `title=` tooltips; every non-trivial / domain / pipeline column header has a `col.title` hover card; no `.badge` boxes around numeric counts or doc-types (use coloured `oconeco/entity-icons` + hover card); no "Show all" button; every column sorts
- [ ] Dense spacing; no cards on index pages; token colours only
- [ ] A two-state value is one clickable state pill (`<button aria-pressed>`), not a pill plus a toggle link
- [ ] A polled job shows `oconeco/job-progress` (n of N, rate, ETA, last checked, stall warning), not just a state word
- [ ] A wait on an agent or LLM shows `oconeco/working` at the top of the answer area (step, seconds, Stop, 20 s stall message), not a muted status line
- [ ] No new raw `keydown` listener; no modifier+digit or Alt+letter defaults
- [ ] New page: one registry row with description and keywords (or an allowlist reason); Ctrl-K finds it by a prefix and by a synonym
- [ ] View model to the template, not an entity; no inline script; JS inits in `htmx.onLoad`
- [ ] Rendered at least one affected page (and a keyboard pass for anything interactive)
- [ ] Smells you saw but didn't fix are listed as follow-ups in the PR
