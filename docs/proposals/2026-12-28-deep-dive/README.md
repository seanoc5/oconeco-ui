# OconEco UI Deep Dive — Morning Decision Brief (2026-12-28)

> **Status:** Research & design synthesis only (read-only across all apps; zero production code changed).  
> **Method:** Independent audits by **Claude Opus** (cold-eye UX best practice + CorpusMinder delta) and **Gemini Neon High** (`oconeco-ui-lib` architecture & code), followed by **two rounds of antagonistic cross-critique** where each model verified the other's claims directly in source code across `oconeco-ui`, `corpusminder-spring`, `SAMlytics`, `civicstrata`, and `fand-app`.  
> **Scope caveat:** Code-verified across all five repos; no live browser rendering or screen-reader run was executed in this pass.

---

## 1. Executive Summary

**The architecture is fundamentally sound, but three things are hurting daily usability right now:**
1. **Live interaction bugs are silently breaking keyboard work** — pressing `Esc` or `F2` while typing in an expanded table row can discard typed text (`table-expand.js`, `keymap.js`); tables emit ~160–180 `tabindex="0"` stops while rows themselves are unreachable by Tab; the first `j` press lands on the **second** row; and forum search suggestions in CorpusMinder are silently dead because `table-search.js` is only loaded on `/corpora`.
2. **Several local fixes hardened into global defaults that fight each other** — forcing `resize-y overflow-auto` onto every panel creates nested scroll traps and irreversible stale pixel heights; auto-Focus Mode fires unexpectedly on 1280px laptops and drops keyboard focus; the right rail can be resized but still cannot collapse independently (`UI-FRM-10` promises it, `split.js` does not ship it); and opening any filtered link wipes saved column/density/page-size preferences (`UI-TBL-24`).
3. **Guidance prose (~304 KB across policy, 248-rule index, and skill) has outrun library adoption** — CorpusMinder cleaned up colours (`bg-white` down to 0, `indigo-` down to 1) and doubled `oconeco/panel` usage since Dec 9, yet only 6 templates use `oconeco/split`, 0 use `oconeco/tabs`, 129 files still have raw `<table>`, and hundreds of hand-built cards slip past its lint gate.

**The adversarial Gemini ↔ Claude loop caught 8 serious traps before any code was written** (Section 8) — including a `COALESCE` SQL bug that would have silently broken height resets in CorpusMinder, a shared CSS cascade collision with CorpusMinder's `.btn-sm` / Bootstrap / daisyUI, an AltGr keyboard conflict on `Ctrl+Alt+\`, and an intentional multi-row split synchronization (`#4201`) on `/forums/{id}` that a naive refactor would have regressed.

---

## 2. Your Asks Checked Against Best Practice

### A. Confirmed Misalignments Worth Fixing (Consensus)

| ID | What you asked / current rule | Why it hurts in practice | Recommended fix | Reverses prior ask? |
|---|---|---|---|---|
| **M-06** | `UI-KEY-13` (outside-in `Esc` order); `F2` / `Esc` in `table-expand.js` | **Data loss:** `F2` lacks `typingGuard`; `keymap.escape` ignores `event.defaultPrevented`, so `Esc` in `ui-field.js`, `sayt-combobox.js`, `command-palette.js`, or a plain input bubbles through and wipes lazy expanded-row `innerHTML`. | Unwind innermost first (`Esc`: dropdown → omnibar → field → row); guard `F2`; never clear dirty row input. | **No** (bug + stale rule wording) |
| **M-01** | `UI-PNL-03` / `UI-PNL-14` (`resize-y overflow-auto` on every panel by default) | Scroll-wheel capture on every card, corner-grip collision with pagers, no keyboard access (breaks P4), and irreversible stale `heightPx` across monitors. | **3-tier content-aware polarity:** natural auto-height (no inner scroll) on facts/forms/filters/short lists; viewport-fit + accessible bottom handle on primary tables; opt-in handle on narratives/logs/Swarm Desk. | **Partly** (2026-11-12, 2026-12-12) |
| **M-07** | `UI-PNL-14` ("saved height always wins", raw `heightPx`, no reset) | A 900px height dragged on a 1440p monitor overflows a 1280×800 laptop forever; accidental 3px drags disable auto-fit permanently; `PanelStateUpdate` cannot clear `heightPx`. | Keep pixel storage (no migration), **clamp rendered height to viewport on load** without overwriting DB, add explicit `clearHeight` reset + double-click / Reset layout action. | **Partly** (2026-12-12) |
| **M-04** | `UI-KEY-15`–`21`, `UI-TBL-28`, `UI-TBL-56` (table keyboard & row controls) | `<tr tabindex="-1">` locks out Tab-only users while `TableModel.kt` emits ~160–180 `tabindex="0"` stops per 20-row table; first `j` lands on row 2 (`row-cursor.spec.js:120`); single-table `ArrowDown` hijacks page scroll. | **One roving tab stop per table**; fix first `j` to row 1; restrict `ArrowDown` to focused tables; make pop-out column opt-in; enable delayed `focusin` hover cards *after* cutting tab stops. | **Partly** (pop-out on every row, 2026-12-09) |
| **M-03** | `UI-FRM-13` / `#273` (auto-Focus Mode defaults to `narrow` `<1100px`) | Clicking a row on a 1280px laptop unexpectedly hides the entire frame (including a details rail the click just populated) and drops focus to `<body>` when the Focus button hides itself. | Default auto-focus to **off** (keep manual toggle + `Ctrl+Shift+\`); move focus cleanly between `focus-toggle` and `focus-exit`. | **Partly** (default only) |
| **M-08** | `UI-TBL-24` (any URL query param ignores all saved table preferences) | Opening a shared/filtered link (`?status=open`) throws away your saved columns, column order, density, and page size. | Separate **query state** (filter/sort/page/engines — URL wins) from **presentation state** (columns/order/density/page size — saved prefs win unless URL overrides). | **Yes** (2026-10-08) |
| **M-10** | `UI-TBL-15/16/18/64`, `UI-DET-06`, Q7 (glyph-only status, types & destructive actions) | Destructive glyph-only Delete is unsafe while 40 `hx-confirm` sites remain and edit-in-place isn't ubiquitous; 16 content-type glyphs exceed working memory without a legend; Status triage requires scanning failures without hovering. | Require **words on Destructive actions** (or inside ☰) and a **collapsible legend for 16 content types**; keep compact glyphs for Visibility, Owner, Pipeline stage & Notes. *(Status words = explicit Decision A1 below.)* | **Partly** (2026-12-07/08/18) |
| **M-14** | `UI-FLT-01/02/09` ("expose all reasonable fields", collapsed until active) | Opening the filter card whenever a filter is active shifts the table down right when results matter; collapsed `"Filters (2)"` hides *which* filters are active. | Show 3–5 primary filters inline + "Add filter" for the rest; keep active filters visible as compact removable chips without shifting the table. | **Partly** (2026-12-18) |
| **M-15** | 304 KB prose across `oconeco-ui-policy.md`, `rules-index.md` (248 rules), `SKILL.md` | Too large for humans or agents to hold in context; already drifting (`UI-PNL-10` contradicts `UI-GEN-12`, duplicate `UI-JOB-10`, malformed `UI-PNL-05` row, stale `UI-FRM-13`). | Land 1-page Charter (`issue oconeco-ui#261`), freeze new prose rules, split active guidance into 1-page pattern specs, push ~150 rules into components & CI lint. | **No** |

### B. Where Our Adversarial Loop Pushed Back to Protect Your Power-User Workflow

The cross-critique deliberately **rejected** five generic consumer-UX suggestions from Pass 1A that would have hurt your daily workflow or broken existing tests:
- **Keep default page size at `20` (not `50`):** `kdeyoga` has multi-second click latency and heavy per-row joins/popovers; `50` is already 1 saved click away in the pager. Fix the contradiction by deleting the stale `"≥25 rows at 1080p"` prose from `UI-GEN-02`.
- **Keep solid high-contrast active tabs (`UI-GEN-13`, 2026-12-20):** Do *not* roll back to subtle tinted fill + 3px border (which you just rejected 8 days ago). Fix `heuresis.css` to match `UI-GEN-13` and fix `tabs.html`'s ARIA markup instead.
- **Keep `16px bold` panel titles (`UI-GEN-12`, `washed-out.spec.js`):** Downgrading to `14px semibold` fails the CI browser contrast/hierarchy gate. Instead, raise entity page titles (`UI-DET-01`) to `20px` and fix stale `UI-PNL-10` prose.
- **Keep `?` as the Ask prefix inside the omnibar:** Zero collision with `?` help outside inputs (`keymap.js` guards typing), and `/` then `?` is the essential Linux fallback when `Ctrl+J` shadows browser Downloads (`UI-OMN-13`).
- **Keep compact glyphs for Visibility, Owner, Pipeline stage, and Notes:** Power users learn fixed 2–5 value metadata icons in one session and save 150–250px of table width.

---

## 3. High-Value Capabilities You Haven't Asked For Yet (Vetted for HTMX + Spring Boot)

| ID | Gap / Opportunity | Concrete HTMX / Thymeleaf / Tailwind 4 Pattern | Impact | Effort |
|---|---|---|---|---|
| **O-01** | **Standalone right-rail collapse + keyboard toggle** | Reuse existing `PanelState.open` + `widthPct` on `splitId` (zero DB migration — already tested in `PanelPrefsIntegrationTest.kt:112-114`!). Stationary toggle button (with badge count) at the right end of the page toolbar + existing 8px edge handle with chevron; shortcut `Alt+Backslash` (`typingGuard: true`, remappable). | **High** | **S** |
| **O-02** | **Complete swap focus & screen-reader announcements** | Give sort headers and controls stable `id`s (native HTMX focus preservation); move `mini-table` search `<input>` **outside** the swapped target so typed chars survive 2–5s latency; add one layout-level `role="status"` live region populated via `HX-Trigger` (`"42 items, sorted by date, page 2 of 5"`). | **High** | **S** |
| **O-03** | **Unsaved-work & failed-autosave protection (`#262`)** | Mark inputs `data-dirty` until confirmed save; show `"Not saved · Retry"` keeping typed text on error; attach `beforeunload` only while dirty; handle 401 (sign-in in new tab + retry) and 409 conflict diff. | **High** | **M** |
| **O-04** | **Complete 6-state region contract (`#264`)** | Standardize first-load, refreshing (dim rows, keep visible, `aria-busy`), empty, no-matches (`Clear filters`), failed (`Retry` via global `htmx:responseError`), and stale (`Updated 14m ago · Refresh`). | **High** | **M** |
| **O-05** | **Non-shifting bulk-action bar + `Shift+↑/↓` (`UI-KEY-18`)** | Overlay the table header or dock at the panel bottom edge so ticking row 1 never shifts row 2 under the cursor; implement `Shift+↑/↓` and Shift-click range select. *(Keep explicit ID POSTs — see Guardrail E5.)* | **High** | **M** |
| **O-06** | **Real `data-density="compact\|comfortable"` toggle** | Drive `--row-h`, `--cell-py`, and `--table-fs` (`13px`/`28px` compact vs `14px`/`34px` comfortable) from `<html>` token vars; wire into Table settings and profile menu. | **Medium** | **M** |
| **O-08** | **Named Views + page-level "Reset layout"** | Named View = saved query string + presentation bundle reachable from `Ctrl+K`; "Reset layout" clears saved height/width overrides via explicit `clearHeight`/`clearWidth` protocol. *(3-tier precedence URL → Server → Default; no `sessionStorage`.)* | **High** | **M** |
| **O-09** | **Shortcut discovery (`?` filter + region grouping)** | Add a filter box to `?` overlay, show focused region's keys first, migrate `?` overlay to native `<dialog>` with labeled Close button, and show a subtle `? Shortcuts` affordance in the frame. | **Medium** | **S** |
| **O-10** | **Skip links, landmarks & region cycling** | Add "Skip to main" / "Skip to table" links, labeled `<nav>`/`<main>`/`<aside>` landmarks, and a non-`F6` next/prev region command. | **Medium** | **S** |
| **O-11** | **Page-level colour & signal budget (`#261`)** | Cap each view at 1 accent, ≤3 status colours, and 1 categorical colour family (rest neutral ink); widen `--line` vs `--line-strong` separation and add `color-scheme: light\|dark` to every theme in `themes.css`. | **High** | **S** |
| **O-13** | **Global reduced-motion & `Match system` theme** | One global `prefers-reduced-motion` rule (covers smooth row-expand scrolling), optional "Match system" theme preference, and CI screenshots per theme + forced-colours. | **High** | **M** |
| **O-14** | **Copy/export current table view** | Add `Copy link`, `Copy rows (TSV)`, and `Export CSV` to Table settings using current filters/sort/columns with raw unformatted numbers. | **Medium** | **S** |

---

## 4. Unified Layout Customization Blueprint

Your core mental model — **main list/table/tree + resizable, collapsible right rail (whole column, never per-panel width) + height-resizable content panels** — simplifies cleanly once we decouple the three orthogonal controls:

1. **Right column width + standalone collapse (same `PanelState` row, zero DB migrations):**
   - `split.js` reads/saves `open` (`true`/`false`) and `widthPct` on `splitId`.
   - When closed: main column expands to 100%, a **stationary toggle button** at the right end of the page toolbar stays in place (carrying a count badge if the rail has active items), and the existing 8px split handle stays docked at the right edge with a chevron (24px hit area) as a quick mouse restore. Shortcut: **`Alt+Backslash`** (`typingGuard: true`, remappable).
   - Native multi-row sync inside `split.js`: rows sharing a `data-oc-split` ID (like CorpusMinder's `forum-cols`, `#4201`) sync **both** width and open/closed automatically, retiring `forum-detail.js`'s `MutationObserver` hack.
   - Keep **`issue oconeco-ui#273` Master/Detail (`side`/`below` placement)** as a **separate** component (it has a different breakpoint `xl`, opposite Focus-Mode behavior, and needs its own DB column in CorpusMinder).
2. **Focus Mode (`Ctrl+Shift+\`) as a transient non-destructive overlay:**
   - Default auto-focus **off**. Entering Focus Mode hides left sidebar + right rail + `[data-focus-collapse]` panels and moves keyboard focus to `Exit focus`; exiting restores each rail's own saved `open` state and returns focus.
3. **Panel height resize (3-tier content-aware + safe reset):**
   - **Static facts, forms, filters, lists ≤10 items:** natural height, no inner scroll, no drag handle.
   - **Primary table/tree:** viewport-fit with `[data-oc-scroll]` as the single scroller + focusable 24px-hit-area bottom resize bar (click toggles fitted ↔ last height, arrow keys adjust, double-click resets).
   - **Secondary tables, long narratives/markdown, logs, Swarm Desk:** natural height up to a cap, then opt-in resize via `Shift+↑/↓` on the panel chevron (zero extra tab stops) + mouse handle.
   - **Height reset protocol:** Clamp rendered `heightPx` to viewport on load; add explicit `clearHeight: Boolean` to `PanelStateUpdate` (SAMlytics picks it up automatically via JPA `applyTo`; CorpusMinder needs a 2-line SQL update to `UserPanelStateRepository.kt:33` because `COALESCE` ignores `null`).

---

## 5. CorpusMinder Delta & Pragmatic Migration Ladder

### Progress Since Dec 9 (563 Commits) vs Remaining Drift

- **Real wins:** `bg-white` dropped to **0**, `indigo-` dropped to **1**, `oconeco/panel` doubled (**21 → 44** templates), `/corpora` and `/corpora/{id}` are now strong reference pages, forum main tabs gained `?tab=` URLs, and short-name links landed (`#4871`).
- **Stuck structure:** Only **6** templates use `oconeco/split` (29 hand-roll grids/asides), **0** use `oconeco/tabs`, raw `<table>` grew (**162 → 192** in 129 files), `title=` sits at **~377–386**, `hx-confirm` at **40**, `localStorage` at **59**, and `layouts/main.html` still enforces `max-w-7xl` (`COMFORTABLE`), a footer on every page, and a `localStorage` sidebar.

### 3-Tier Migration Ladder (274 Page Templates Without Boiling the Ocean)

- **Tier 0 (6 high-ROI unlocks fixing dozens of pages at once):**
  1. **Immediate hotfix PR:** Load `table-search.js` and `tabs.js` in `layouts/main.html` (restores live dead forum search suggestions immediately).
  2. Ship `color-scheme` + base themed form-control rules (covers dark-mode contrast + 16px phone inputs).
  3. Ship standalone right-rail collapse in `oconeco/split` (unblocks 29 templates without rewriting their structure).
  4. Remove `layouts/main.html:793` `max-w-7xl` cap + footer (`:802-820`) and handle existing users with `COMFORTABLE` saved.
  5. Replace `layouts/main.html:938-1021` `localStorage` sidebar with shared `oconeco/frame`.
  6. Widen CorpusMinder's UI lint gate to detect `bg-surface rounded-lg shadow-sm p-6` hand-built cards, Filter buttons, `name="size"`, hand-made tabs, and `hx-target="body"` (ratchet from today's baseline).
- **Tier 1 (13 daily-driver pages = ~80% of operator value):**
  - **Filtered lists (copy `/corpora` recipe):** `/forums/{id}/needs-you`, `/content`, `/forums`, `/questions`, `/statements`, `/mail`.
  - **Detail & workspace pages (adopt collapsible split + `oconeco/tabs`):** `/content/{id}`, `/forums/{id}` (keeping shared `forum-cols` sync), `/forums/{id}/desk`, `/questions/{id}`, `/concepts/{id}`, `/discover`, `/concepts` (blessing Wunderbaum as an explicit ontology-tree exception).
  - **Dashboard cleanup (without merging away `/dashboard`):** Migrate its 3 cards off `UserPanelPreference`/`panel-collapse.js` to `PanelState` and point Quick Search at `/discover`.
- **Tier 2 (Convert by pattern, not one-off tickets):** 10 copied 3-column detail pages, remaining Filter-button lists, 11 hand-tabbed workspaces, and queue/workbench pages.
- **Tier 3 (120+ long-tail admin routes — minimum viable floor):** Shared `admin-page-header.html`, readable dark-mode controls, no horizontal scroll on phones, shared table for growing lists, zero new lint regressions — only fully convert when already editing a page.

---

## 6. Taming the 304 KB Guidance (Connecting to `issue oconeco-ui#261`)

| Layer | Content | Budget | Loaded by agents |
|---|---|---|---|
| **1. UI Charter (`docs/ui-charter.md`, `#261`)** | Audience ("expert by default, learnable without training"), 8–10 principles, **conflict precedence line** | **1 page (~50 lines)** | Always |
| **2. Pattern Specs** | Table, Tree, Panel & Rail, Filters, Form & Autosave, Tabs, Omnibar, Frame, Job Status, Detail Page | **1 page each (~60 prose rules total)** | Only the active pattern |
| **3. Component Contracts** | Params, defaults, live `/admin/ui-kit` examples | Beside code | When editing component |
| **4. Automated Checks** | Unified CI lint entry point + contrast/Playwright/a11y tests | Unlimited | CI reports failures only |
| **5. Decision Archive** | Dated history, reversals, old surveys | Unlimited | Never by default |

- **Charter Conflict Precedence:** `don't lose user work › accessible & keyboard-operable › predictable › recognisable › dense › attractive`.
- **Rule for rules:** Every rule names its enforcement (**component default**, **automated check**, or **human judgement**); only human judgement earns prose (~150 of 248 existing rules move out of prose into components/CI). One complaint on one page is a **fix**; it becomes a rule only on a second page or app.
- **Ergonomic panel API (`C9`):** Replace `panelfit`'s 16 positional arguments with `panel(id, title, body, opts)` accepting an inline map *or* optional Kotlin model (amending `UI-TPL-14` so template-only panels don't force controller boilerplate; lint option keys in CI).

---

## 7. Actionable Roadmap (Duplicate-Checked Against Open Issues)

### Wave 0 — Uncontroversial Bugs & Quick Wins (Zero Policy Reversals)
*Note: `issue oconeco-ui#324` (nested panel drag) already has open `PR oconeco-ui#329` waiting in `needs-you`.*

- **W0-1 (`oconeco-ui`):** Fix 4-part `Esc`/`F2` data loss (`table-expand.js:913` `typingGuard`, `keymap.js:576` `defaultPrevented` early return covering `ui-field.js` and `command-palette.js:3803/4056`, `sayt-combobox.js:138` `preventDefault` when open, plain-input first-`Esc` + dirty-row guard).
- **W0-2 (`corpusminder-spring`):** Load `table-search.js` + `tabs.js` in `layouts/main.html` (restores dead forum search suggestions; removes mislabeled `(Ctrl+K)` on Recent button at `:375`).
- **W0-3 (`oconeco-ui`):** Declare `color-scheme: light` / `dark` in all 9 themes in `themes.css`; fix `display-taxonomy.css:45` `[data-theme="night"]`; fix `heuresis.css:44-56` active tab contrast (`UI-GEN-13`); regenerate stale `tests/colour/palettes.json` from `themes.css`; fix `table.html:372` pager border colour token and `#320` titles.
- **W0-4 (`oconeco-ui`):** Fix first `j` landing on row 2 (`table-expand.js:501-504`, `row-cursor.spec.js:120`) and stop single-table `ArrowDown` hijacking page scroll when unfocused.
- **W0-5 (`oconeco-ui`):** Fix `frame.js:213` keyboard focus handoff on Focus Mode enter/exit; fix `tabs.html:107-109` (`aside` outside `role="tablist"`, `<nav>` + `aria-current` for link tabs); fix `keymap.js:351` unlabeled Close button (`<dialog>`) and `column-chooser.html` `role="menu"`; remove links inside `role="tooltip"`.
- **W0-6 (`oconeco-ui`):** Fix `panel.js` `pointercancel` leak + listen to `oconeco:tab-show`, `oconeco:frame-change`, `oconeco:header-pin`; add load-once guards to the 8 unguarded lib JS scripts with global listeners (`#318` class).
- **W0-7 (`oconeco-ui`):** Fix 5 stale/broken doc entries: `UI-PNL-10` (14px → 16px), `UI-FRM-13` (`frame.focus`), `UI-KEY-13` (`Esc` order), duplicate `UI-JOB-10`, and malformed `UI-PNL-05` row in `docs/rules-index.md`.

### Wave 1 — Core Layout, Interaction & Governance Upgrades (Pending Sean's Sign-Off)

| Item | Change | Reverses prior ask? | Related issues |
|---|---|---|---|
| **C1** | Standalone right-rail collapse (`open` + `widthPct`, stationary toggle + 8px edge handle, `Alt+Backslash`, native multi-row sync in `split.js`). Keep `#273` Master/Detail separate. | No (completes `UI-FRM-10`) | Closes `#31`; complements `#273` |
| **C2** | 3-tier content-aware panel height resize (natural auto-height on facts/forms/filters; viewport-fit + accessible handle on primary tables; opt-in on narratives/logs/Swarm Desk). | Partly (2026-11-12, 2026-12-12) | Refines `#272` |
| **C3** | Clamp saved `heightPx` to viewport on load + explicit `clearHeight` Reset layout protocol (coordinated `PanelStateUpdate` + CorpusMinder `UserPanelStateRepository.kt:33`; SAMlytics automatic). | Partly ("saved always wins") | New |
| **C4** | One roving tab stop per table (strip ~160 informational `tabindex="0"` stops, make pop-out opt-in), **then** enable delayed `focusin` hover cards + stable sort-link IDs + move `mini-table` search outside swap target. | Partly (pop-out on every row) | New |
| **C5** | Turn automatic Focus Mode **off** by default (keep toggle button & `Ctrl+Shift+\`). | Partly (default only) | Refines `#273` / `PR #302` |
| **C6** | Separate URL query params from saved presentation prefs (columns, order, density, page size survive filtered links). | **Yes** (`UI-TBL-24`, 2026-10-08) | New |
| **C7** | Words on Destructive actions, 13px compact table text, collapsible legend for 16 content types, **and Status column words + glyph (Decision A1)**. | Partly (2026-12-08) | Amends `UI-DET-06`, `UI-TBL-07` |
| **C8** | Land 1-page Charter (`issue oconeco-ui#261`) with conflict precedence + colour budget, freeze new prose rules, split active policy into pattern specs, add 5 high-value AST checks to `check.mjs` (`#265`), and opt-in `components.css` for SAMlytics + CI class check. | No | Closes `#261`, `#265` |
| **C9** | `panel(id, title, body, opts)` map/optional-model signature (replacing 16-arg `panelfit`) + linted option keys. | **Yes** (`UI-TPL-14`) | New |
| **C10** | Align sidebar Command button copy (`UI-FRM-06`): in Heuresis apps opens **Places** without claiming `Ctrl+K` freezes Command; keep `Ctrl+K` = last tab and `/` = All. | Wording only | New |

### Wave 2 — CorpusMinder High-ROI Modernization
- **W2-1:** Page shell cleanup (`max-w-7xl` removal + `COMFORTABLE` migration, footer removal, shared `oconeco/frame` sidebar replacing `localStorage`).
- **W2-2:** Widen CorpusMinder UI lint gate (real hand-built card patterns, Filter buttons, `name="size"`, hand-made tabs, `hx-target="body"`).
- **W2-3:** Tier 1 filtered lists adopt `/corpora` recipe (6 daily lists) + Tier 1 detail/workspace pages adopt C1 collapsible split & `oconeco/tabs` (keeping `forum-cols` shared sync and blessing Wunderbaum for `/concepts`).
- **W2-4:** Dashboard cleanup (migrate 3 cards off `UserPanelPreference` to `PanelState`; point Quick Search at `/discover`; keep `/dashboard` until telemetry justifies retiring it).

---

## 8. The 8 "Do NOT Do" Guardrails (Caught by Gemini ↔ Claude Cross-Critique)

1. **E1 — Don't clear `heightPx` by sending `0` or `null`:** `PanelState.kt:70` clamps `0` up to `48px`, and CorpusMinder's `COALESCE(EXCLUDED.height_px, ...)` (`UserPanelStateRepository.kt:33`) silently ignores `null`. Use an explicit `clearHeight: Boolean` field updated with CorpusMinder's SQL in the same release.
2. **E2 — Don't auto-load one `components.css` into every app:** It overrides CorpusMinder's unlayered `.btn-sm` (72 uses in 34 templates), CivicStrata's Bootstrap 5 (`.btn-primary`, `.badge`), and fand-app's daisyUI 4 (`.badge`). Ship it opt-in (SAMlytics first) + a CI check verifying each app defines the classes `oconeco-ui-lib` emits.
3. **E3 — Don't blindly redirect `/dashboard` → `/`:** Drops real features (lazy stats, admin searches tab, Quick Search cascade) and risks a redirect loop via `SearchHomeController.kt:28-29` if auth rules ever shift or a session lacks a local user row.
4. **E4 — Don't split the shared `forum-cols` split ID on `/forums/{id}`:** It is an intentional operator feature (`#4201`) asserted by `ForumControllerTest.kt:1706`. Move the sync cleanly into `split.js` instead.
5. **E5 — Don't POST filter queries for bulk actions:** Risks ACL/Solr/SQL divergence, stale-filter silent mutation between preview and submit, and synchronous `edit_event` transaction blow-up. Stick to explicit IDs + docked bar + `Shift+↑/↓`.
6. **E6 — Don't add a `sessionStorage` tier to layout precedence:** Server-side Thymeleaf cannot read `sessionStorage`, guaranteeing SSR layout jump/FOUC and cross-tab split-brain. Use URL → Server → Default + viewport clamping + Reset layout.
7. **E7 — Don't build a lazy, sortable `treegrid` into `oconeco/table`:** Keep `oconeco/table` tree mode lightweight for small hierarchies and formally bless Wunderbaum for 1,000+ node ontology trees (`/concepts`).
8. **E8 — Don't add a global `htmx:afterSettle` focus-restoration hook:** On 2–5s latency it loses mid-flight typed characters and pops focus-triggered hover cards after every sort. Use stable element `id`s (native HTMX) and keep search inputs outside swap targets.

---

## 9. Companion Pass Reports

All raw independent audits and adversarial critiques are preserved in this directory for full traceability:

- [pass1a-claude-ux-best-practice-audit.md](pass1a-claude-ux-best-practice-audit.md) — Claude Opus cold-eye UX best-practice audit (M-01–M-15, O-01–O-14, guidance architecture).
- [pass1b-gemini-technical-audit.md](pass1b-gemini-technical-audit.md) — Gemini Neon High `oconeco-ui-lib` code & architecture audit.
- [pass2-claude-corpusminder-audit.md](pass2-claude-corpusminder-audit.md) — Claude Opus CorpusMinder delta (Dec 9 → Dec 28) & 3-tier migration ladder.
- [pass3a-claude-critique-of-gemini.md](pass3a-claude-critique-of-gemini.md) — Round 1 antagonistic critique: Claude Opus on Gemini Pass 1B.
- [pass3b-gemini-critique-of-claude.md](pass3b-gemini-critique-of-claude.md) — Round 1 antagonistic critique: Gemini Neon High on Claude Pass 1A & Pass 2.
- [pass4-claude-reconciliation.md](pass4-claude-reconciliation.md) — Round 2 adversarial reconciliation & consensus blueprint.

---

## 10. Approved Decisions, Simplification Cuts & Filed Issue Map (2026-12-28)

Operator approved **Wave 0**, **Status column glyph + short word (`B1`)**, **Wave 1 (`C1`–`C10`)**, and the **Fresh-Start Simplification Cuts (`A2`, `A3`, `A4`, `A5`, `A6`, and partial `A1`)** on 2026-12-28.

### Wave 0 — Filed Bugs (Zero Policy Reversals)
- `issue oconeco-ui#331` — 4-part `Esc`/`F2` expanded-row data loss (`W0-1`)
- `issue corpusminder-spring#5286` — Load `table-search.js` + `tabs.js` globally; fix Recent `(Ctrl+K)` mislabel (`W0-2`)
- `issue oconeco-ui#332` — `color-scheme` on all themes, `night` display-taxonomy fix, sync `palettes.json`, pager border token (`W0-3`)
- `issue oconeco-ui#333` — First `j` lands on row 1; stop unfocused single-table `ArrowDown` hijacking scroll (`W0-4`)
- `issue oconeco-ui#334` — Focus Mode focus handoff, `tabs`/`column-chooser`/tooltip ARIA, native `<dialog>` `?` overlay (`W0-5`)
- `issue oconeco-ui#335` — `panel.js` `pointercancel`, tab/frame/header refit hooks, 8 missing JS load-once guards (`W0-6`)
- `issue oconeco-ui#336` — Fix 5 stale/broken rule-index entries + CI guard (`W0-7`)

### Wave 1 & Simplification Cuts (`A1`–`A6`, `B1`, `C1`–`C10`)
- `issue oconeco-ui#337` — Status column coloured glyph + short word (`B1`)
- `issue oconeco-ui#338` — Standalone right-rail collapse + stationary toggle + `Alt+Backslash` + native multi-row sync (`C1`; supersedes `#31`)
- `issue oconeco-ui#339` — 3-tier content-aware panel height resize + viewport clamping + explicit `clearHeight` reset (`C2` + `C3`)
- `issue oconeco-ui#340` — 1 roving tab stop/table, delayed `focusin` hover cards, stable sort IDs, opt-in pop-out, retire stacked dates & conditional top-count formula (`C4` + `A5`)
- `issue oconeco-ui#341` — Auto-Focus Mode off by default (`C5`)
- `issue oconeco-ui#342` — Decouple URL query params from saved presentation prefs (`C6` / `UI-TBL-24`)
- `issue oconeco-ui#343` — Words on destructive actions + 13px compact table text with `data-density` hook (`C7`)
- `issue oconeco-ui#344` — `panel(id, title, body, opts)` replacing 16-arg `panelfit` + linted keys (`C9`)
- `issue oconeco-ui#345` — Simplify Heuresis into centered `<dialog>`, drop floating drag / Flat-vs-Grouped / `Alt+←/→` / legacy mode, align sidebar Command button (`C10` + partial `A1`)
- `issue oconeco-ui#346` — Retire `header-pin` variants, `mini-table`, `view-mode` Basic/Advanced, and 3-profile keymap remapping (`A2`)
- `issue oconeco-ui#347` — Consolidate 4 waiting/loading systems into `click-feedback` + unified inline `progress`; deprecate `busy-dialog` (`A3`)
- `issue oconeco-ui#348` — Prune to 3 themes/app + 5–6 semantic colour families, retire freshness/deadline colour micro-rules, simplify `cloud.js`, ship opt-in `components.css` (`A4`)
- `issue oconeco-ui#261` (updated) — 1-page UI Charter, conflict precedence, colour budget, ~55-rule prose cap, move app-specific specs to app docs (`C8` + `A6`)
- `issue oconeco-ui#265` (updated) — Upgrade `check.mjs` with `--base` diff ratchet + 5 starter AST checks (`C8`)

### Wave 2 — CorpusMinder Companion & Tier 0 Issues
- `issue corpusminder-spring#5317` — Honor `PanelStateUpdate.clearHeight` in `UserPanelStateRepository` (`COALESCE` fix for `C3`)
- `issue corpusminder-spring#5318` — Page shell cleanup: remove `max-w-7xl` & footer on working pages, adopt `oconeco/frame` (`W2-1`)
- `issue corpusminder-spring#5319` — Widen UI lint gate (`shadow-sm` hand-built cards, Filter buttons, `name="size"`, hand-made tabs, `hx-target="body"`) (`W2-2`)
