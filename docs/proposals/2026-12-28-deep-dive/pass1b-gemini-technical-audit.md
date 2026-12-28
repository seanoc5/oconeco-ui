# Pass 1B — Technical & Library Architecture Audit (`oconeco-ui`)

**Auditor:** Principal Frontend & Design Systems Engineer (independent pass)  
**Date:** 2026-12-28  
**Scope:** `oconeco-ui-lib/src/main/` (Thymeleaf fragments, 31 client JS modules, 16 CSS files, Kotlin view models), `docs/` (`oconeco-ui-lib.md`, `oconeco-ui-policy.md`, `rules-index.md`), `tests/` (`templates/check.mjs`, `colour/*`, `js/specs/washed-out.spec.js`), `scripts/ui-lint-metrics.sh`, and open/recent issues `#31`, `#261–#265`, `#273`, `#280`, `#302`, `#315`, `#318`, `#320`, `#323`, `#324`.

---

## Executive Summary & Architecture Scorecard

`oconeco-ui-lib` has genuinely strong architectural bones: Kotlin-driven table/tab view models (`TableModel`, `TabStripModel`), server-side preference persistence (`PanelState`, `PanelStatesAdvice`), a single keyboard registry (`keymap.js`), automated WCAG contrast gates (`ThemesCssContrastTest`, `tests/colour/*.test.mjs`, `washed-out.spec.js`), and recent memory-leak hygiene (`#315`).

However, inspecting the actual code reveals **six structural fault lines** that explain recurring downstream bugs and policy drift across the four Spring Boot apps:

| Domain | Health | Primary Structural Defect |
|---|---|---|
| **Right-column layout & Focus Mode** | **Fragmented** | `split.html` (resize) and `frame.js` (focus/sidebar) have no shared column primitive; standalone right-rail collapse does not exist; `:has(> [data-frame="details"])` CSS selectors and missing event hooks break under nesting and HTMX. |
| **Card/table vertical resize & viewport-fit** | **Buggy by default** | Default `resize-y` on every panel triggers nested-drag corruption (`#324`), irreversible stale `heightPx` (cannot be cleared in `PanelStateUpdate`), double scrollbars, missing refit hooks (`oconeco:tab-show`, `oconeco:frame-change`), and zero keyboard support. |
| **Keyboard & WAI-ARIA engineering** | **Uneven** | 14/31 JS modules lack load-once guards (same class as `#318`); `hover-card.js` fails to open on `focusin` and puts links inside `role="tooltip"`; `table.html` `tr[tabindex="-1"]` blocks Tab-only users; HTMX swaps drop focus to `<body>` everywhere except pagination. |
| **CSS tokens & component styles** | **Split-brain** | 8 core classes emitted by lib templates (`.btn-*`, `.badge`, `.ui-input`, `.ui-select`, `.empty-state`) have **zero CSS definitions** in `oconeco-ui-lib`; `display-taxonomy.css` fails in `night` theme; `palettes.json` tests stale provisional hexes; `heuresis.css` violates `UI-GEN-13`. |
| **Fragment API ergonomics** | **Over-parameterized** | `panel.html` has 9 telescoping fragment overloads culminating in **16 positional parameters** (`panelfit`), forcing callers like `settings.html:44` and `filters.html:53` to pass 8 consecutive `null`/`false` placeholders. |
| **Policy-to-Lint enforcement** | **4x duplicated, narrow** | 248 rules in prose (`docs/rules-index.md`, including a malformed `UI-PNL-05` row and duplicate `UI-JOB-10` ID), enforced by 4 separate narrow scripts (`check.mjs` checks 1 rule; `ui-lint-metrics.sh` uses Perl regexes for 6; `#265` proposes a 4th). |

---

## 1. Right-Column Layout Customization (Resize + Collapse + Focus Mode)

### 1.1 How `oconeco/split` + `oconeco/frame` (`PR #302` / `#273`) Actually Work Today

1. **`oconeco/split`** (`templates/oconeco/split.html:32-45`, `static/oconeco/js/split.js:1-163`):
   - Ships **only** the vertical drag handle (`div[data-oc-split-handle][role="separator"]`). Consuming apps must copy-paste the entire outer flex container, `th:with="splitPs=..."`, inline `th:style="|--oc-split-start: ...|"`, `data-oc-split="<id>"`, `data-oc-split-default`, `[data-oc-split-start]`, and right-column wrapper (`split.html:13-20`). As `split.html:24` warns, the ID and default percentage must be repeated **three times** and kept equal by hand.
   - `split.js:64-72` mutates `--oc-split-start` (clamped 30–80% by default) and PUTs `{panelId: splitId, widthPct}` to `oconeco-panel-prefs-url`. Below `64rem` (`lg`), the handle is `hidden` and inputs are ignored.
   - **Concrete bugs in `split.html` / `split.js`:**
     - `split.html:39-40` hardcodes `aria-valuemin="30"` and `aria-valuemax="80"` on initial SSR even when the caller overrides `data-oc-split-min`/`max` (only corrected after first interaction in `split.js:69-70`).
     - `split.js:114` computes `((e.clientX - rect.left) / rect.width) * 100` without subtracting the handle width (`w-2`) or flex gaps (`gap-2`), and uses pure percentages with no pixel floor on the right rail. On a `1024px` (`lg`) viewport with a `240px` sidebar (`784px` remaining), an 80% split leaves only `~132px` for the right rail — crushing rail panels.
     - No `aria-controls` links the separator to `[data-oc-split-start]`.

2. **`oconeco/frame` (`PR #302`)** (`frame.html`, `frame.js`, `frame.css`, `FrameState.kt`):
   - **Left sidebar rail (`oc-frame-collapsed`):** Persisted in `PanelState.open` under `frame.sidebar`, rendered server-side on `<html>` (`FrameState.htmlClass`), toggled via `Ctrl+\` (`frame.js:458`) or `[data-frame="toggle"]`. Collapses `[data-frame="sidebar"]` to `--oc-frame-rail` (`4rem`) with icon centering and custom hover tooltips (`#oc-frame-tip`).
   - **Focus Mode (`oc-frame-focus`):** Transient per-page CSS overlay (no longer sticky across reloads since PR `#302`; full-page `drill` links hand off focus once via `sessionStorage` `oconeco.frame.drill` with a 15s TTL, `frame.js:89-122`). Auto-focus preference uses two boolean rows (`frame.autofocus` and `frame.autofocus.always`, `FrameState.kt:27-29`).
   - When active (`frame.css:83-98`), `html.oc-frame-focus` sets `display: none !important` on **both** `[data-frame="sidebar"]` and `[data-frame="details"]`, hides `[data-oc-split-handle]`, forces `[data-oc-split-start]` to `flex: 1 1 100% !important`, and overrides non-split parents with `grid-template-columns: minmax(0, 1fr) !important`. It also folds `[data-focus-collapse]` panels (`frame.js:137-166`) without saving to `panel-prefs`.

### 1.2 Why Standalone Right-Rail Collapse Is Missing & What Breaks Today

1. **No independent right-rail state or stub:** `FrameState.kt` has no right-rail ID, `frame.html` has no right-rail collapse button or collapsed edge stub, and `split.js` has no collapsed state. Today, hiding the right rail forces the user into Focus Mode (`Ctrl+Shift+\`), which simultaneously hides the left navigation sidebar and folds `[data-focus-collapse]` panels.
2. **Fragile `:has(> ...)` child combinators in `frame.css:87-98`:**
   - `html.oc-frame-focus [data-oc-split]:has(> [data-frame="details"]) > [data-oc-split-handle]` requires `[data-frame="details"]` to be a **direct child** of `[data-oc-split]`. If an app wraps the rail column (`<div class="lg:flex-1"><aside data-frame="details">...</aside></div>`), the `:has(> ...)` rule **fails to match**: the right rail goes `display: none`, but the drag handle stays visible and `[data-oc-split-start]` stays stuck at `70%` with a 30% blank void.
   - Conversely, `frame.css:96` (`html.oc-frame-focus :has(> [data-frame="details"]):not([data-oc-split]) { grid-template-columns: minmax(0, 1fr) !important; }`) matches **any** non-split parent of `[data-frame="details"]`, blindly clobbering 3-column grids or non-grid containers.
3. **Broken coordination with `panel.js` viewport-fit:**
   - Entering/exiting Focus Mode dispatches `oconeco:frame-change` (`frame.js:202`), which `panel.js` **never listens to**.
   - `frame.js:146-150` folds `[data-focus-collapse]` panels by directly mutating `p.body.hidden = true` without dispatching `oconeco:panel-toggle`. When a metadata/filter panel above a primary table folds away in Focus Mode, `panel.js` never recalculates `docTop` or `maxHeight`, leaving the primary table capped at its shorter pre-focus height.
4. **Unscoped `panelParts()` & toggle-event tracking (`frame.js:128-135, 170-173`):**
   - `section.querySelector('[data-panel-toggle]')` and `closest('[data-oc-focus-folded]')` do not scope to the immediate `[data-panel]` boundary, so toggling a nested panel can drop the restore marker on an outer focus-folded panel.
5. **No `next-to` vs `below` master/detail placement (`#273`):**
   - Issue `#273` explicitly requires toggling a details card between `next-to` (side-by-side with `oconeco/split`) and `below` (stacked underneath), persisted in `PanelState` without losing loaded HTMX content, and activating at `xl+` (`1280px`). None of this exists yet (`PanelState.kt` has no `placement`/`dock` field; `frame.css` and `split.html` both hardcode `lg` = `1024px`).
6. **Blocked sidebar toggle inside Focus Mode (`frame.js:206, 460`):**
   - Pressing `Ctrl+\` while in Focus Mode is silently dropped instead of cleanly peeking/restoring the sidebar or leaving focus.

### 1.3 Cleanest Unified Primitive: `oconeco/split :: columns` + Unified Rail State

**Key architectural insight:** `PanelState.kt:15-18` **already stores `open: Boolean?` AND `widthPct: Int?` on the same `PanelState` record.** A single `splitId` (e.g. `corpus-cols` or `frame.details`) can persist **both** the right rail's collapsed state (`open = false`) AND its dragged width (`widthPct = 68`) in the existing `panel_prefs` table with **zero DB migrations**. Adding one nullable enum field `placement: String? = null` (`"side"` | `"below"`, validated in `PanelStateUpdate.isValid`) completes `#273` backward-compatibly.

**Proposed unified fragment & state contract:**

1. **Fragment `oconeco/split :: columns(id, defaultPct, railTitle, collapsible, dockable, main, rail)`** (replaces copy-pasted flex wrappers while keeping `handle` backward-compatible):
   - Emits `[data-oc-split="${id}"]` with a single source of truth for `id`, `defaultPct`, SSR `--oc-split-start`, `data-oc-split-open="${open}"`, `data-oc-split-placement="${placement}"`, and `data-frame="details"` directly on the `[data-oc-split-end]` column (eliminating the `:has(> ...)` mismatch).
   - **Draggable width (a):** Single vertical handle `role="separator"` between `[data-oc-split-start]` and `[data-oc-split-end]` (never per-panel width). Enforces **both** percentage bounds (30–80%) and a pixel floor (`min-width: 16rem` / `256px` on the rail when open, or `calc()` accounting for handle+gap) so narrow `lg` viewports never crush rail cards. Sets `aria-controls` + accurate SSR `aria-valuemin`/`aria-valuemax`.
   - **Standalone collapsible right column (b):** When `collapsible = true`:
     - Clicking the rail's collapse button (or pressing `Ctrl+Alt+\` / `Shift+\` — avoid `Ctrl+]` which conflicts with browser/editor indent; or register `frame.details` on `$mod+Alt+Backslash` / `Alt+\` — note `UI-KEY-04` allows non-letter Alt chords, or `$mod+Period` / `g r`) sets `data-oc-split-open="false"` and PUTs `{panelId: splitId, open: false}` (leaving `widthPct` untouched).
     - Renders a slim **collapsed rail stub** (`w-9` / `2.25rem` vertical strip on the right edge with an expand chevron button, vertical `railTitle`, and optional badge count) so the user always sees that a supporting rail exists and can reopen it in 1 click without touching the left sidebar.
     - `[data-oc-split-start]` expands to `flex: 1 1 auto` and `[data-oc-split-handle]` hides cleanly via attribute selector `[data-oc-split-open="false"]` (no fragile `:has()` needed).
   - **Focus Mode (c) + Master/Detail `next-to`/`below` (`#273`):**
     - `html.oc-frame-focus` remains a **non-destructive transient overlay** (`Ctrl+Shift+\`): hides `[data-frame="sidebar"]`, hides `[data-oc-split-end]` AND its collapsed stub, hides `[data-oc-split-handle]`, and folds `[data-focus-collapse]`. Leaving Focus Mode restores each rail to its exact saved `frame.sidebar` and `<splitId>.open` states.
     - For master/detail (`#273`, `dockable = true`): a separate `data-oc-master-detail` attribute on the main column's list+detail split keeps that split **visible inside Focus Mode** (only `[data-frame="details"]` supporting rails hide), and toggles `data-oc-split-placement="side" | "below"` (CSS flex-row at `xl+` vs flex-col) without moving or re-fetching the HTMX DOM subtree, persisting `{panelId: detailSplitId, placement}` via `PanelState`.
   - **Event contract:** Both `frame.js` and `split.js` dispatch `oconeco:layout-change` (replacing/aliasing `oconeco:frame-change`), which `panel.js` (`queueFit`) and `table-expand.js` (`setRowMax`) listen to.

| Mode / State | `frame.sidebar` (saved) | `<splitId>.open` (saved) | `<splitId>.widthPct` (saved) | `oc-frame-focus` (transient) | Visible Layout (`lg+`) |
|---|---|---|---|---|---|
| Default | `true` | `true` | `70` | off | Full left menu + 70% main + handle + 30% right rail |
| Sidebar rail | `false` | `true` | `70` | off | `4rem` icon rail + 70% main + handle + 30% right rail |
| **Right collapsed** | `true` | **`false`** | `70` (preserved) | off | Full left menu + ~97% main + `2.25rem` right stub |
| Both collapsed | `false` | `false` | `70` (preserved) | off | `4rem` icon rail + main + `2.25rem` right stub |
| **Focus Mode** | (untouched) | (untouched) | (untouched) | **on** | 100% main (or master/detail `xl+` split) + folded aux panels |

---

## 2. Height-Resizable Cards & Tables (`resize-y` + Viewport Fit)

### 2.1 Code-Level Bugs & UX Traps Found

1. **Bug 1 — Nested resize drag bubbles to outer panel (`#324`, CONFIRMED in `panel.js:198-236`):**
   - `bindBody(body)` binds `pointerdown` on every `[data-panel-body]` without checking `event.target.closest('[data-panel-body]') === body` and without `event.stopPropagation()`. When a nested panel's bottom-right corner sits within `HANDLE_PX` (`24px`, `panel.js:78`) of the outer panel's bottom-right corner, **both** handlers pass the hit-test, pin height on both bodies, and save an unintended `heightPx` for the outer panel on `pointerup`.
2. **Bug 2 — Irreversible stale `heightPx` across monitors, zoom, and HTMX swaps (`panel.html:182`, `panel.js:135-139, 220-234`, `PanelState.kt:70`):**
   - Dragging a panel by `> 2px` sets `body.dataset.fitUser = '1'` and saves `{panelId, heightPx: Math.round(after)}`. On every future load, `panel.html:182` renders inline `style="height: ${h}px"`, causing `panel.js:138` to opt the panel out of viewport-fit **permanently**.
   - **Protocol deadlock:** `PanelStateUpdate.applyTo` (`PanelState.kt:70`) writes `heightPx = heightPx?.coerceIn(MIN_HEIGHT_PX, MAX_HEIGHT_PX) ?: base.heightPx`. Because `null` means "unchanged", there is **no wire value to clear `heightPx` back to `null` (auto-fit)**, and `panel.js` has **no reset gesture** (unlike `split.js`'s double-click reset).
   - **Real-world failure:** A user drags a table to `920px` on a `1440p` monitor, then opens the app on a `1280×800` laptop (or zooms to 125%). The panel renders at `920px` (overflowing the entire viewport) with no way to return to viewport-fit. Conversely, if a filter narrows 100 rows down to 2 rows, `panel.js:14` deliberately never re-trims a saved `heightPx`, leaving 800px of dead white space.
3. **Bug 3 — `pointercancel` / blur leaves inline `height` & `maxHeight` stuck (`panel.js:217-235`):**
   - `bindBody` listens only to `document.addEventListener('pointerup', ..., { once: true })`. If the drag ends via `pointercancel` (touch interruption, Alt+Tab, window blur), `pointerup` never fires; `body.style.maxHeight = natural + 'px'` and the pinned `body.style.height = before + 'px'` remain stranded until the user clicks somewhere else on the page.
4. **Bug 4 — `mini-table.html` actively fights `panelfit` + `resize-y` (`mini-table.html:23` vs `panel.js:167, 206-225`):**
   - `mini-table.html:23` calls `panelx` (which enables `panelfit(..., true)`) with `bodyClass = 'resize-y overflow-auto min-h-16 max-h-[80vh]'`.
   - On load, `panel.js:167` overwrites `max-h-[80vh]` with inline `max-height: <95% vh>px`. When the user drags the panel, `panel.js:222, 225` clears inline `maxHeight = ''`, causing the Tailwind class `max-h-[80vh]` to **suddenly snap back in** and cap the user's manual drag!
   - Also, `mini-table.html` omits `data-fill` and `data-oc-scroll`, so `fitPanels()` never treats it as a table panel and `scrollers()` fails to preserve its scroll position during refits.
5. **Bug 5 — Double nested scroll containers & wheel scroll-trapping (`panel.html:137, 183` + `table.html:83`):**
   - `panel.html:137` forces `resize-y overflow-auto` onto **every** panel body by default (`#272`). Inside it, `table.html:83` puts `overflow-x-auto overflow-y-auto` on `[data-oc-scroll]`.
   - `panel.html:183` attempts to flex-constrain `[data-fill]` children using a brittle 2-level child combinator (`[&>[data-fill]]` and `[&>[data-fill]>[data-fill]]`). As soon as a caller wraps `oconeco/table` in two containers (e.g., an HTMX outer target div + a form/layout wrapper, per `panel.html:20-26`), `flex-1 min-h-0` breaks, `[data-oc-scroll]` expands to full height, `[data-panel-body]` becomes the vertical scroller instead, the sticky `<thead>` breaks or scrolls out with the top pager, and the bottom pager disappears below the fold!
   - Even on plain text/fact panels, default `overflow-auto` + `panelfit` `max-height` turns every panel into an independent wheel-scroll trap when scrolling down a detail page.
6. **Bug 6 — Missing refit triggers (`panel.js:187-191`):**
   - `panel.js` only calls `queueFit()` on `window.resize`, `oconeco:panel-toggle`, and `htmx.onLoad`. It **ignores**:
     - `oconeco:tab-show` (`tabs.js:155`): any panel inside an initially hidden tab had `getClientRects().length === 0` at load time (`panel.js:140`), so switching to that tab leaves its panels **completely unfitted**!
     - `oconeco:frame-change` (`frame.js:202`): entering/exiting Focus Mode or collapsing the sidebar changes line wrapping and `docTop` without refitting.
     - `oconeco:header-pin` (`header-pin.js`): changing header pinning alters `pinnedHeaderPx()` without refitting.
7. **Bug 7 — CSS `resize: vertical` is keyboard-inaccessible and visually ambiguous:**
   - Native CSS `resize: vertical` has **zero keyboard support** (directly violating Policy P4 / `UI-GEN-05`), renders a tiny 15×15px bottom-right corner triangle that collides with scrollbars in Firefox/Chrome, and is unusable on touch devices.
8. **Bug 8 — `table-expand.js` lifecycle, stale `--oc-row-max`, and `ResizeObserver` layout thrash (`#315`):**
   - `#315` fixed Gecko's `ResizeObserver` DOM retention on `htmx:beforeCleanupElement` (`table-expand.js:626-635`). However:
     - `setRowMax(table)` (`table-expand.js:158-163`) computes `--oc-row-max = max(96, host.clientHeight / 2)` **only once on `expand()`**. If the user drags the panel taller to read an expanded row, `--oc-row-max` stays stuck at half the old height!
     - `clipIsCutOff(box)` (`table-expand.js:557-564`) executes `box.querySelectorAll('*')` and reads `clientWidth`/`scrollWidth` on every descendant of every cell of every row inside `refreshAllSoon` (`ResizeObserver`). On a 200-row × 8-column table with nested chips/spans, every window/split resize triggers ~3,000+ synchronous DOM queries and layout reads in one tick.
     - Non-HTMX DOM replacements (unless manually dispatching `htmx:beforeCleanupElement` as `undo-toast.js` does) still orphan `sizeWatcher` targets; checking `!table.isConnected` inside `refreshAllSoon` and calling `unwatchSize(table)` is a zero-cost safety net.

### 2.2 Architectural Remedy: Replace Default `resize-y` with Smart Auto-Height + Explicit Resize Handle

**Stop putting `resize-y overflow-auto` on every `oconeco/panel` by default.** Reverse the polarity:

| Panel Category | Default Sizing Behaviour | Explicit Drag Handle? |
|---|---|---|
| **Metadata / fact blocks, forms, settings, filters, short lists (≤10 items)** | **Natural auto-height** (`overflow-visible`, no `resize-y`, no scroll trap). Never needs a height cap or drag grip. | **No** |
| **Long narrative / notes / logs / markdown panels** | **Auto-height up to CSS `max-height`** (`min(65dvh, content)` via `panelfit`), scrolls cleanly only when content exceeds cap. | **Optional opt-in** (`resizable = true`) |
| **Primary tables, sub-tables (`[data-fill]`), split detail panes** | **Viewport-fit `max-height`** (90% remaining space for primary table, 80–90% for sub-tables) with `[data-oc-scroll]` as the **single** internal scroller (`body` is `overflow-hidden flex flex-col`, never `overflow-auto`). | **Yes — explicit bottom drag bar** |

**Explicit Resize Handle Specification (replacing native CSS `resize: vertical`):**
- Render a slim `6px` bottom bar (`data-panel-resize-handle`, `role="separator"`, `aria-orientation="horizontal"`, `tabindex="0"`, `aria-label="Resize panel height (drag, arrow keys, or double-click to reset)"`) **only** on panels that opt in (or automatically when a panel contains `[data-fill]`).
- **Fixes `#324` by construction:** the handle is a direct child of `<section data-panel>` (scoped via `handle.closest('[data-panel]')`), completely eliminating corner-coordinate bubbling (`HANDLE_PX`).
- **Fixes keyboard a11y (P4):** `ArrowUp`/`ArrowDown` adjust height by `32px`, `Home` resets to auto-fit.
- **Fixes stale `heightPx` forever:**
  1. Double-clicking the handle (or pressing `Home`) clears inline `height`, removes `data-fit-user`, re-runs `fitOne()`, and sends `{panelId, heightPx: 0}` (sentinel in `PanelStateUpdate.applyTo`: `heightPx == 0 -> null`) to clear the saved override server-side.
  2. Even when a saved `heightPx` exists, `panel.js` clamps rendered height to `min(savedHeightPx, 0.95 * (vh - header) - chrome)` on smaller screens (without overwriting the saved DB value) so moving from a 1440p monitor to a 1280×800 laptop never overflows the viewport.
- Clean up both `pointerup` **and** `pointercancel` in `bindBody` / handle drag, and wire `panel.js` to listen to `oconeco:tab-show`, `oconeco:frame-change`, and `oconeco:header-pin`.

---

## 3. Keyboard Navigation & Accessibility Engineering

### 3.1 Concrete WAI-ARIA & Keyboard Engineering Gaps

| Component & File | Concrete Technical Defect | Standard / Policy Violated |
|---|---|---|
| **14 of 31 lib JS modules** (`keymap.js`, `command-palette.js`, `busy-dialog.js`, `click-feedback.js`, `text-annotate.js`, `toast.js`, `undo-toast.js`, `job-toast.js`, `view-prefs-toolbar.js`, `working.js`, `highlight.js`, `ask-page.js`, `type-chip.js`, `markdown-lite.js`) | **Missing load-once guard** (same bug class as `#318`). If re-evaluated inside a swapped `<main>` (e.g., `fand-app` history restore), `keymap.js` wipes `window.keymap`, discards all prior bindings/layers, and installs a **second unsubscribed `tinykeys` window listener**! `command-palette.js` duplicates all global listeners and DOM nodes. | `#318`, `UI-TPL-07` |
| **`table.html:218, 259`** + **`table-tree.js`** | **No roving `tabindex` on table rows; Tab-only users locked out of tree toggles.** Every `<tr tabindex="-1">` and every `<button data-tree-toggle tabindex="-1">` is excluded from the Tab order. A keyboard user who does not know `j`/`k` can **never** focus a `<tr>` to press `Enter`, `e`, `x`, `i`, or `←`/`→` on a `role="treegrid"`. In `treegrid` mode (`table.html:88`), `<tr>` also lacks `aria-posinset` / `aria-setsize` and `<td>` cells are not managed as focusable `gridcell`s per APG Treegrid pattern. | WAI-ARIA APG Treegrid, P4 (`UI-GEN-05`) |
| **`hover-card.js:322`** + **`table.html:111-146`**, **`panel.html:152-176`**, **`glyph.html:17-37`**, **`visibility.html:36`**, **`popout.html:19`** | **1. Hover cards do NOT open on `focusin`:** `hover-card.js:322` binds `trigger.addEventListener('focusin', onEnter)`, which only sets `state.over = true` — it never opens the card! Users must know the undocumented `i` key, directly contradicting `UI-GEN-06` & `UI-TBL-02` ("hover ~400ms, keyboard focus, or `i`").<br>**2. Interactive controls inside `role="tooltip"`:** `panel.html:170,175` (`help.moreHref` link) and `HoverCardHtml.kt:87` (`linkHref`) render `<a>` links inside `role="tooltip"` (`table.html:120,143`, `glyph.html:34`, `tabs.html:117`). Screen readers flatten `role="tooltip"` to plain text and hide interactive descendants.<br>**3. Missing `aria-describedby`:** omitted on column headers (`table.html:111,116,130,135`), panel titles (`panel.html:152-156`), glyph cells (`glyph.html:17,29`), visibility glyphs (`visibility.html:36`), and popout links (`popout.html:19`) — only `bulkActions` (`table.html:62`), `tabs.html:72,93`, and `Cell.badge`/`number`/`dateCompact` set it. | WCAG 1.4.13 (Content on Hover or Focus), WAI-ARIA `tooltip` role, `UI-GEN-06` |
| **`keymap.js:343-370`** | **Help overlay (`?`) is a `<div role="dialog">` with an unlabeled Close button.** `#keymap-help-close` (`keymap.js:351`) has **no `aria-label="Close"`** (just an SVG without `aria-hidden="true"`!), so screen readers announce it as an unlabeled button. The manual `trapOverlayTab` (`keymap.js:377-397`) only queries `a[href], button:not([disabled])` and misses other focusables; switching to native `<dialog>` (`showModal()`) gives true inert background + focus trap for free. | WCAG 4.1.2 (Name, Role, Value), `UI-COL-11` |
| **`command-palette.js:4101-4131, 4218`** + **`heuresis.css:44-56`** | **1. Native `title=` violation inside lib JS:** `command-palette.js:4130` sets `heuresisSemanticBox.title = '...'` (violating `UI-GEN-06`).<br>**2. Non-roving Heuresis tablist:** `command-palette.js:4105-4118` puts every `[role="tab"]` in the Tab sequence (`tabindex` unset) and ignores `ArrowLeft`/`ArrowRight`/`Home`/`End` on the tablist (only handling `Alt+ArrowLeft/Right`), diverging from `tabs.js` and WAI-ARIA Tabs APG.<br>**3. `localStorage` policy violation:** `command-palette.js:2178, 2190` reads/writes `localStorage` for collapsed result groups (`oconeco.palette.collapsedGroups.v1`), contradicting `UI-PNL-05` / `UI-TBL-23`. | WAI-ARIA APG Tabs, `UI-GEN-06`, `UI-PNL-05` |
| **`column-chooser.html:22-42`** + **`column-chooser.js`** | **Invalid `role="menu"` hierarchy & missing `aria-controls`.** `column-chooser.html:25` declares `role="menu"`, then places `<div tabindex="0">`, `<input type="checkbox">`, and `<button>` move controls inside it (none have `role="menuitem*"`), breaking screen reader menu navigation. Toggle button lacks `aria-controls`. Opening the panel (`column-chooser.js:46-56`) does not move focus into the panel. | WAI-ARIA `menu` role requirements |
| **`table-expand.js:123-128, 241-251, 899-911`** + **`bulk-select-kit.js`** | **1. Focus loss & race conditions:** `focusFirstField` (`table-expand.js:126`) uses an arbitrary `setTimeout(..., 50)` which races with lazy HTMX loads (focus never lands on lazily fetched fields!). `loadPanel` (`table-expand.js:249`) swaps `#details` with no `aria-live` announcement or optional focus handoff.<br>**2. Promised keys unimplemented:** `UI-KEY-16` promises `Ctrl+Enter` opens the row's detail link in a new tab (`table-expand.js:899-911` only registers `['Enter']`); `UI-KEY-18` promises `Shift+ArrowUp/Down` extends bulk selection (`bulk-select-kit.js` only registers `['x']`). | `UI-KEY-16`, `UI-KEY-18`, P4 |
| **HTMX `outerHTML` focus loss** (`mini-table.html:43-50`, `settings.html:88-134`, `table.html:111, 130`) | **Focus drops to `<body>` on every non-pager HTMX swap.** Only `table-expand.js:728-745` restores focus after pagination. Typing in `mini-table.html:47`'s `<input type="search">` triggers `hx-swap="outerHTML"` on `#<tableId>-card`, **destroying the focused search input mid-keystroke** (and `type="search"` violates `UI-FLT-07`!). Toggling a boolean pill or resetting a row in `settings.html:88, 134` (`hx-swap="outerHTML"` on `[data-setting-key]`) destroys the focused button/input and drops focus to `<body>`. Clicking a sort header in `table.html:111,130` (`hx-swap="outerHTML"` on `#<tableId>-wrap`) drops focus off the sort link. | P4 (`UI-GEN-05`: "after an HTMX swap, focus lands somewhere sensible") |
| **`split.html:36-42`** | `role="separator"` hardcodes `aria-valuemin="30" aria-valuemax="80"` regardless of `data-oc-split-min`/`max` and lacks `aria-controls`. | WAI-ARIA Window Splitter APG |

### 3.2 Recommended Shared Focus-Restoration Primitive (`htmx-focus.js` or inside `keymap.js`)

Rather than patching focus restoration ad hoc in every component, add a 40-line generic HTMX focus-preservation hook (loaded once alongside `keymap.js`):
- On `htmx:beforeSwap`, if `document.activeElement` is inside `event.detail.target` and has an `id` (or `[data-focus-key]` / `[data-sort-col]` / `[data-setting-key]`), record `{ id, selectionStart, selectionEnd }`.
- On `htmx:afterSettle`, if focus fell to `document.body` (or `null`), look up the matching replacement element by `id` (or selector) and restore focus (+ caret position for text inputs like `mini-table` search!).
- This immediately fixes `settings.html`, `table.html` sort links, `mini-table.html` search/sort/page, and `oconeco/field` inline saves in one stroke.

---

## 4. Visual Hierarchy & Density in CSS / Tokens

### 4.1 Nine Concrete Technical Inconsistencies Across Themes & Components

1. **`display-taxonomy.css:45` breaks in `night` dark mode (2.3:1 contrast failure):**
   - `display-taxonomy.css:45-49` defines dark origin hues under `:root[data-theme="dark"], [data-oc-scheme="dark"]`. The shared dark theme in `themes.css:362` is **`[data-theme="night"]`** — not `"dark"`! Without an extra `[data-oc-scheme="dark"]` attribute, `night` inherits the light hues (`#1f5fa8` / `#7a3fb0`), which `display-taxonomy.css:31` itself notes drop to **2.4:1 / 2.3:1** on dark surfaces.
   - **Fix:** Add `:root[data-theme="night"]` to `display-taxonomy.css:45` (or move `--oc-origin-source` / `--oc-origin-calculated` into `themes.css` where `ThemesCssContrastTest` automatically gates them across all 9 themes!).
2. **`brand/brand.css` is an unused orphan that has already drifted from `themes.css`:**
   - `brand/brand.css:12-15` defines `--brand-green: #5AAC1F`, `--brand-blue: #02589F`, `--brand-teal: #4CBABD`, `--brand-gold: #FCB806`.
   - `themes.css` defines `--stripe-1` `#58AC1C`, `--stripe-2`/`--accent` `#0057A3`, `--stripe-1` `#4DBABB`, `--stripe-3` `#F7A21B`. Every single logo colour has drifted by 2–15 RGB steps because `themes.css:54` prohibits `var()` references (its regex contrast parser only accepts `#rrggbb`) and nothing imports `brand.css`.
3. **`tests/colour/palettes.json` tests stale provisional hexes and skips 4 of 9 themes:**
   - `palettes.json:2` still carries the comment *"Hex values marked provisional are placeholders until themes.css (#7) lands; then regenerate this file from it."*
   - Its hexes disagree with `themes.css` on **all five apps** (e.g., `corpusminder` `page` `#f1f2f4` vs `#EDEDE8`, `accent` `#1f5fa8` vs `#0D5BA6`, `ok` `#1a7f37` vs `#2F5E10`; `fand-app` `accent` `#5a8a2e` vs `#2F6B12`), and `colour-precedence.test.mjs` never tests `night`, `high-contrast`, `honey-gold`, or `paper`.
4. **Split-brain component CSS — 8 core classes emitted by lib templates do not exist in `oconeco-ui-lib`:**
   - Grep confirms **zero definitions** in `oconeco-ui-lib/src/main/resources/static/oconeco/css/` for `.btn-primary`, `.btn-secondary`, `.btn-quiet`, `.btn-danger`, `.badge`, `.ui-input`, `.ui-select`, or `.empty-state` — yet `button.html`, `table.html`, `filters.html`, `table-search.html`, `column-chooser.html`, and `Cell.badge()` all emit them!
   - Meanwhile `field.css` defines a **second, incompatible class family** (`.ui-control`, `.ui-badge`, `.ui-badge-ok/warn/bad/info/neutral`) used by `field.html` and `settings.html`. Every consuming app must hand-maintain copies of `.btn-*`, `.badge`, `.ui-input`, `.ui-select`, and `.empty-state`, guaranteeing visual drift across the 4 apps.
5. **Missing CSS tokens referenced by templates and policy:**
   - `mini-table.html:29-32` emits `text-ent-discussion`, `text-ent-content`, `text-ent-search`, `text-ent-language` — **none of these exist in `themes.css`** (`--ent-*` is undefined, so they silently render with no colour in Tailwind 4 apps!).
   - Policy `UI-TBL-12` (`--fresh-1`…`--fresh-4`) and `UI-TBL-39` (`--due-open`, `--due-closed`) are likewise absent from `themes.css`.
6. **2-tier border hierarchy (`#261`) is undermined inside `themes.css` and lib templates:**
   - `high-contrast` (`themes.css:453-459`) sets `--page: #FFFFFF` == `--surface: #FFFFFF` (1.0:1) and `--line: #8C8C8C` == `--hairline: #8C8C8C` (identical — zero distinction between outer region borders and inner row dividers).
   - Across the 7 light themes, `--line` and `--line-strong` are nearly identical (e.g. `honey-gold`: `#9D875B` vs `#9C8559` — 1 RGB step!), while lib templates use `border-line-strong` **58 times** vs `border-line` **1 time** (`popout.html:36`), making `--line` almost dead in the library.
   - `table.html:372` pager bar uses bare `border-b` / `border-t` with **no colour token** — in Tailwind 4, that inherits `currentColor` (`--ink`), drawing a stark black/white line instead of `--line`.
   - `field.css:53` `.ui-read-row` uses `var(--line)` (heavy 3:1 region border) instead of `var(--hairline)` between inner key/value rows.
   - **Double-bordered box-in-a-box:** Placing `oconeco/table` (`table.html:83`: `border border-line-strong rounded-lg shadow`) inside `oconeco/panel` (`panel.html:142`: `rounded-lg border border-line-strong`) draws two nested rounded boxes with a redundant drop shadow.
7. **`heuresis.css:44-56` violates `UI-GEN-13` (Active tabs contrast):**
   - Clickable inactive tabs use `color: var(--ink-muted)` and the active tab uses `background: none; border-bottom-color: var(--accent)` instead of `bg-accent text-accent-ink font-semibold` / `text-ink`. `template-text-guard.test.mjs` missed this because it only inspects `tabs.html`.
8. **Typography & highlight mismatches:**
   - `#320` confirmed: `popout.html:31`, `composer.html:34`, and `keymap.js:350` use `text-sm font-semibold` instead of P3's `text-base font-bold text-ink`.
   - `table.html:234, 309` renders table body cells at `text-sm` (`14px`), contradicting Policy P2 / `UI-TBL-07` / `UI-COL-09` (`12.5px` for dense Workspace Mode tables).
   - `table-search.js:116` highlights matches with `bg-accent/20 text-inherit`, violating `UI-COL-03` (opacity modifiers silently fail in Tailwind 3) and contradicting `bg-warn-soft text-ink` used by `table.html:303` and `command-palette.js` (`#231`).
9. **`--accent` vs `--accent-text` ambiguity:**
   - `themes.css` sets `--accent` and `--accent-text` to identical hexes in all 9 themes, while `scripts/ui-lint-metrics.sh:291` flags `text-accent` in `corpusminder` as `gold_text` (exempting `in_lib` because 12+ lib templates still use `text-accent`, whereas `HoverCardHtml.kt:89` uses `text-accent-text`). Standardizing lib templates on `text-link` (for links) and `text-accent-text` (for non-link accent text) removes the special-case hack.

---

## 5. Policy-to-Code & Lint Enforcement Gap

### 5.1 Rule Audit of `docs/rules-index.md` (248 Rules)

First, two mechanical bugs in `docs/rules-index.md` itself:
- **Line 157** (`UI-PNL-05`) starts with `| | SK | UI-PNL-05 |` (broken Markdown table row, causing `grep -c "^| UI-"` to undercount at `247` instead of `248`).
- **Lines 222 and 224** both declare **`UI-JOB-10`** (one for runs panels, one for working indicators — ID collision violating the permanent-ID rule).

Categorizing all 248 rules by where enforcement actually belongs:

| Category | Est. Rule Count | Examples | Action |
|---|---:|---|---|
| **A. Enforced by lib fragments, Kotlin builders & contrast tests** | **~95 (38%)** | `UI-TBL-01/02/08/09/13–18/21/26–31/44/46–47/56`, `UI-PGR-02–05`, `UI-FLT-01–08`, `UI-PNL-02/06–09/12–14`, `UI-JOB-01–09`, `UI-COL-02/04/06/08/12`, `UI-VIZ-01–04`, `UI-GEN-13` | **Eliminate from prose.** Replace with one rule: *"Use the `oconeco/*` component & Kotlin model; never hand-roll."* |
| **B. Mechanically lintable in CI (HTML AST + JS/CSS static check)** | **~55 (22%)** | `UI-GEN-06` (`title=`), `UI-GEN-12` (`opacity-*`/`text-ink-muted` on cells/tabs), `UI-FRM-03` (duplicate `<h1>`), `UI-TBL-10` (filler `—`/`N/A`), `UI-TBL-33/63` (`.badge` counts / `btn-primary` in rows), `UI-TBL-45` (raw `<table>`), `UI-PNL-01` (hand-built cards), `UI-DET-15` (`whitespace-pre*`), `UI-FRS-03` (`hx-confirm`/native `confirm()`), `UI-KEY-01/02` (stray `keydown`), `UI-COL-01/03/07` (literal Tailwind colours, `dark:`, gold text), `UI-TPL-01/07` (inline `<script>`, CDN scripts, `localStorage`), `UI-MOB-02` (viewport meta) | **Move out of prose into one unified AST linter (`tests/templates/check.mjs`)** with diff-scoped ratchet (`#265`). |
| **C. Human-judgment UX & domain architecture rules** | **~53 (21%)** | `UI-GEN-01–05`, `UI-FRM-01–02/04–05/07–11`, `UI-DET-01–06/08–10`, `UI-FRS-01–02/05–11`, `UI-NAV-01–06`, `UI-MOB-01/05–09`, `#261` Charter (Workspace vs Public mode, above-the-fold budget, dignified empty/error states) | **Keep in prose:** distill into `#261`'s 1-page `docs/ui-charter.md` + short architecture spec. |
| **D. Retired, superseded, app-specific, or contradictory** | **~45 (18%)** | `UI-TBL-22` (retired), `UI-OMN-08` (pre-Heuresis), `UI-TBL-34` (historical build order), `UI-TBL-10` vs `field.html` em-dash, `UI-PNL-10` (says 14px semibold panel title — directly contradicts P3/`UI-GEN-12`'s `text-base font-bold` 16px!!), `UI-BRW` empty section, `UI-TPL-02` migration notes | **Archive/prune** into changelog; fix `UI-PNL-10` contradiction immediately. |

> **Notable prose contradiction caught:** `UI-PNL-10` (`docs/rules-index.md:162`) still mandates *"14px semibold title"*, directly contradicting `UI-GEN-12` / Policy P3 (`text-base font-bold`, 16px, `#242`) and `template-text-guard.test.mjs:30-34`!

### 5.2 What Is Missing from `tests/templates/check.mjs` & Why the 4 Linters Must Consolidate

Today enforcement is split across **four disconnected tools**:
1. `tests/templates/check.mjs` — uses `parse5` (real HTML5 AST!), but enforces **only 1 rule** (`UI-DET-15`: `whitespace-pre*` on containers).
2. `scripts/ui-lint-metrics.sh` — embeds 215 lines of **Perl regex HTML parsing** inside bash to count 6 rules (`filter_button`, `title_attr`, `gold_text`, `hand_filter_form`, `page_size_select`, `long_ago_date`). Regex HTML parsing breaks on multi-line Thymeleaf attributes, nested expressions, and inline comments.
3. `NoLiteralPaletteClassesTest.kt` — JUnit regex check covering **only `oconeco-ui-lib`**, unavailable to consuming apps' CI.
4. Proposed `#265` (`tests/lint/ui-ratchet.mjs`) — proposes creating a **4th** script for 5 diff-scoped checks.

**Consolidation architecture:** Upgrade `tests/templates/check.mjs` (already Node 22 + `parse5` + CI-tested in `.github/workflows/ci.yml:132-147`) into **one unified AST linter** with CLI modes: `--mode=all`, `--base <git-ref>` (diff-scoped ratchet for `#265`), `--metrics`, `--baseline <file>`, and inline `<!-- ui-lint-ignore: <rule-id> <reason> -->`. Retire the Perl regex scanner in `scripts/ui-lint-metrics.sh` (keep it as a thin wrapper calling `node check.mjs` for backward compatibility).

**15 Concrete Rules Missing from `check.mjs` Today:**

1. `no-title-attr` (`UI-GEN-06`): `title=` / `th:title=` outside `<title>` and `<abbr>` (also scan `.js` for `.title =` to catch `command-palette.js:4130`!).
2. `no-native-confirm` (`UI-FRS-03` / `#263` / `#265`): `hx-confirm`, `window.confirm(`, `window.alert(`.
3. `no-literal-colour` (`UI-COL-01` / `UI-COL-03` / `#265`): literal Tailwind palette classes (`bg-white`, `text-gray-*`, `dark:*`, `bg-*/opacity` in v3 apps) — port `NoLiteralPaletteClassesTest.kt`'s proven regex into `check.mjs` so all 4 apps share it.
4. `no-gold-text` (`UI-COL-07`): palette-aware check migrated from `ui-lint-metrics.sh`.
5. `no-raw-table` (`UI-TBL-45` / `#265`): `<table` outside `oconeco/table.html` / `mini-table.html` without `ui-lint-ignore`.
6. `no-hand-built-card` (`UI-PNL-01` / `#265`): bordered titled containers (`rounded*` + `border*` + `bg-band`/`<h2>`) outside `oconeco/panel.html`.
7. `no-filter-submit-button` & `no-hand-filter-form` (`UI-FLT-01/04`): migrated from `ui-lint-metrics.sh` onto `parse5` AST (zero regex false positives!).
8. `no-type-search` (`UI-FLT-07`): `<input type="search">` (catches `mini-table.html:47` immediately!).
9. `no-hand-page-size` & `no-long-ago-date` (`UI-PGR-05`, `UI-TBL-09`): migrated from `ui-lint-metrics.sh`.
10. `no-duplicate-h1` (`UI-FRM-03` / `#265`): `<h1` on working pages outside reading-mode/layout allowlist.
11. `no-p6-in-data` & `no-washed-out-classes` (`UI-GEN-03/12`, `#320`): `p-6`/`py-4` in data regions; `text-sm font-semibold` on panel/section headings; `opacity-*` on table rows/cells or clickable tabs.
12. `no-thyme-if-replace-combo`: `th:if` + `th:replace` on the same HTML element (a silent runtime footgun documented in `empty.html:16` and `table.html:290`!).
13. `no-interactive-in-tooltip` & `a11y-button-name`: `<a` or `<button` inside `role="tooltip"`; icon-only `<button>`/`<a>` lacking `aria-label`, `aria-labelledby`, or `.sr-only` text (catches `keymap.js:351`!).
14. `no-inline-script-or-cdn` (`UI-TPL-07`): inline `<script>` blocks and external `http(s)://` `<script>`/`<link>` tags.
15. `js-guardrails` (optional `--js` pass): raw `addEventListener('keydown')` without `// keymap-exempt:`, `localStorage` usage in UI preference scripts, and missing load-once IIFE guards in `oconeco-ui-lib/src/main/resources/static/oconeco/js/`.

---

## 6. Ranked Top-10 Technical Recommendations

Ranked by **architectural leverage × cross-app defect elimination**.

| Rank | Recommendation | Exact File Paths | Complexity | Blast Radius | Dependencies / Issues |
|---:|---|---|---|---|---|
| **1** | **Unify `oconeco/split` + right-rail collapse + `#273` master/detail placement** into `oconeco/split :: columns(...)`, reusing `PanelState.open` + `PanelState.widthPct` on `splitId` and adding validated `PanelState.placement` (`side`/`below`). Fix `frame.css` `:has()` selectors, add collapsed right-rail stub + hotkey, and fire `oconeco:layout-change` so `panel.js` & `table-expand.js` refit. | `templates/oconeco/split.html`, `static/oconeco/js/split.js`, `templates/oconeco/frame.html`, `static/oconeco/js/frame.js`, `static/oconeco/css/frame.css`, `kotlin/com/oconeco/ui/frame/FrameState.kt`, `kotlin/com/oconeco/ui/panel/PanelState.kt` | **L** | **Medium** (additive fragment + CSS; existing `handle` callers stay compatible) | Closes `#31`, `#273`; refines PR `#302` |
| **2** | **Fix `oconeco/panel` resize architecture:** fix nested drag bubbling (`#324`) and `pointercancel` leak; add `heightPx = 0` reset sentinel in `PanelStateUpdate` + double-click/keyboard reset + viewport clamping for stale `heightPx`; flip default `resize-y` off for non-table/static panels and ship an accessible bottom `role="separator"` drag bar for resizable panels; wire `oconeco:tab-show`, `oconeco:frame-change`, `oconeco:header-pin` to `queueFit()`. | `templates/oconeco/panel.html`, `static/oconeco/js/panel.js`, `kotlin/com/oconeco/ui/panel/PanelState.kt`, `templates/oconeco/mini-table.html` | **M–L** | **High** (touches every panel across 4 apps; needs Playwright matrix across Chrome + Firefox) | Closes `#324`; prevents `#280`-class regressions |
| **3** | **Consolidate all 4 template/policy linters into `tests/templates/check.mjs`** (`parse5` AST + `--base` diff-scoped ratchet + `--metrics`/`--baseline` + JS pass), retiring Perl regexes in `ui-lint-metrics.sh` and absorbing `#265`'s `ui-ratchet.mjs`. Fix `docs/rules-index.md` (`UI-PNL-05` row, duplicate `UI-JOB-10`, `UI-PNL-10` contradiction) and prune ~150 code/lint-enforced rules from prose. | `tests/templates/check.mjs`, `scripts/ui-lint-metrics.sh`, `docs/rules-index.md`, `docs/oconeco-ui-policy.md`, `.github/workflows/ci.yml` | **M** | **Low** (CI/tooling only; diff-scoped ratchet avoids breaking legacy app templates) | Closes `#265`, accelerates `#261` |
| **4** | **Ship shared component CSS + fix theme token drift:** create `oconeco/css/components.css` (owning `.btn-*`, `.badge`, `.ui-input`, `.ui-select`, `.empty-state`, unifying with `field.css`); fix `display-taxonomy.css` `[data-theme="night"]` dark-mode contrast bug; sync `brand/brand.css` + regenerate `tests/colour/palettes.json` directly from `themes.css` (covering all 9 themes); fix `heuresis.css` tabs (`UI-GEN-13`), `high-contrast` `--hairline`, `table.html` pager `border-line-strong` & double-border inside panels, and `#320` panel titles (`popout.html`, `composer.html`, `keymap.js`). | `static/oconeco/css/themes.css`, `display-taxonomy.css`, `heuresis.css`, `field.css`, `brand/brand.css`, `tests/colour/palettes.json`, `templates/oconeco/{table,popout,composer,mini-table}.html`, `static/oconeco/js/{keymap,table-search}.js` | **M** | **Medium** (visual changes across all 9 themes — verified by `ThemesCssContrastTest`, `tests/colour/*`, `washed-out.spec.js`) | Closes `#320`; enables `#261` 2-tier border rule |
| **5** | **Fix keyboard & WAI-ARIA defects across core widgets + add generic HTMX focus restoration:** (a) add `htmx:beforeSwap`/`afterSettle` focus+caret restoration (fixes `settings.html`, `mini-table.html`, `table.html` sort); (b) fix `hover-card.js` to open on `focusin`, switch interactive hover cards (`panel-help`, `HoverCardHtml` links) from `role="tooltip"` to `role="group"`, add missing `aria-describedby`; (c) add roving `tabindex="0"` on active/first row in `table.html` + `table-expand.js` and implement `Ctrl+Enter` (`UI-KEY-16`) & `Shift+↑↓` (`UI-KEY-18`); (d) migrate `keymap.js` help overlay to native `<dialog>` with `aria-label="Close"`; (e) fix `column-chooser.html` `role="menu"` misuse. | `static/oconeco/js/{keymap,hover-card,table-expand,bulk-select-kit,column-chooser}.js`, `templates/oconeco/{table,panel,glyph,visibility,popout,column-chooser,mini-table}.html` | **M** | **Medium** (improves screen reader & keyboard UX without changing app controller contracts) | Closes P4 / `UI-GEN-05`, `UI-GEN-06`, `UI-KEY-16/18` gaps |
| **6** | **Add load-once guards to the remaining 14 lib JS scripts + CI unit guard** so HTMX `<main>` swaps / history restores (e.g. `fand-app`) can never double-bind `keymap.js`, `command-palette.js`, `busy-dialog.js`, `click-feedback.js`, `toast.js`, `undo-toast.js`, `working.js`, etc. | 14 files in `oconeco-ui-lib/src/main/resources/static/oconeco/js/`, plus a new `node:test` guard in `tests/js/` | **S** | **Low** (100% defensive, zero behavior change on single-include pages) | Eliminates `#318` class of bugs permanently |
| **7** | **Introduce `PanelModel` (Kotlin) to replace `panel.html`'s 16-parameter telescoping overload chain (`panel`..`panelfit`),** matching `TableModel` and `TabStripModel`. Keep existing fragment signatures as thin deprecated wrappers during app migration. | `kotlin/com/oconeco/ui/panel/PanelModel.kt` (new), `templates/oconeco/panel.html`, `templates/oconeco/{settings,filters,mini-table}.html` | **M** | **Low** (additive API; existing callers compile unchanged) | Fulfils `UI-TPL-14`; simplifies `#323` decision cards & `#262` form panels |
| **8** | **Ship shared HTMX resilience (`#264`) & native `<dialog>` confirm (`#263`) primitives:** slow-swap dimming (`>350ms` + `aria-busy`), inline panel `htmx:responseError` Retry box (reusing `oconeco/empty :: notice`), optimistic `[data-optimistic-toggle]` rollback, and `oconeco/confirm-dialog` intercepting `htmx:confirm` on `[data-oconeco-confirm]`. | New `templates/oconeco/confirm-dialog.html`, `static/oconeco/js/{confirm-dialog,htmx-resilience}.js`, `static/oconeco/css/htmx-resilience.css` | **M** | **Low–Medium** (opt-in layout includes; zero breaking changes) | Closes `#263`, `#264`; unblocks `UI-FRS-03` ratchet |
| **9** | **Upgrade `oconeco/field` for `#262` (2-col compact form grid, blur+submit validation, ≥2 error summary, `data-dirty-guard`, `Saving…/Saved/Retry` live slot)** and fix `field.html`'s `—` empty filler inconsistency with `UI-TBL-10`. | `templates/oconeco/field.html`, `static/oconeco/css/field.css`, new `static/oconeco/js/form-guard.js` | **M** | **Low** (additive classes/attributes on `oconeco/field`) | Closes `#262` |
| **10** | **Modularize `command-palette.js` (5,506 LOC monolith) & fix `table-expand.js` perf/staleness:** split `command-palette.js` into focused modules (or clean sections with shared `tabs.js` roving-tabindex for Heuresis, remove `.title =` at line 4130, move collapsed-group state off `localStorage` into `PanelState`); in `table-expand.js`, update `--oc-row-max` on panel/window resize, optimize `clipIsCutOff` to avoid `querySelectorAll('*')` per cell, and prune detached tables in `refreshAllSoon`. | `static/oconeco/js/command-palette.js`, `static/oconeco/js/table-expand.js` | **L** | **High** (omnibar + table core; strong existing Playwright coverage mitigates risk) | Resolves tech debt from `#228`, `#232`, `#315` |
