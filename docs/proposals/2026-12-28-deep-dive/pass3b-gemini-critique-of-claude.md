# Pass 3B: Antagonistic Cross-Critique of Claude Opus (Pass 1A & Pass 2)

**Critic:** Gemini Neon High (code-verified adversarial pass)  
**Targets:** `pass1a-claude-ux-best-practice-audit.md` and `pass2-claude-corpusminder-audit.md`  
**Verification basis:** Direct source inspection of `oconeco-ui-lib/src/main/`, `tests/`, `docs/`, and `/opt/work/springboot/corpusminder-spring/src/main/` (both templates, static JS/CSS, and Kotlin controllers/config).

---

## Executive Verdict

Claude's Pass 1A and Pass 2 deliver **several genuine, high-severity finds that Gemini's Pass 1B missed** — most notably the `Esc`/`F2` data-loss bug (M-06), the 160-tab-stop explosion + first-`j` bug (M-04), the `frame.js` focus-loss + auto-focus default (M-03), missing `color-scheme`, and the live dead `table-search.js` bug on CorpusMinder forum pages.

However, **Claude also repeatedly violates its own evidence standard** when it shifts from bug-finding to prescribing fixes:
1. **Missed comments, tests, and controllers cause outright regressions:** Recommending separate split IDs on `/forums/{id}` (Pass 2 `B2`) breaks operator issue `#4201`; downgrading panel titles to `14px semibold` (M-12) breaks the CI browser gate `washed-out.spec.js`; redirecting `/dashboard` → `/` (Pass 2 `B12`) creates an infinite redirect loop for anonymous visitors via `SearchHomeController.kt:29` + `SecurityConfig.kt:357`.
2. **Generic consumer-SaaS UX dogma overrides legitimate single-operator power-user ergonomics:** Banning panel resize everywhere except 1 table (M-01), inflating default page size 2.5× to 50 on a multi-second-latency server (M-09), reverting Sean's 8-day-old high-contrast active-tab ruling back to the exact tinted-tab + 3px-edge style he just rejected (M-13), and retiring `?` as an Ask prefix to fix a collision that cannot happen (M-05).
3. **Several O-items hide severe HTMX / Thymeleaf / Spring Boot traps:** Filter-query bulk mutations (O-05), `sessionStorage` shadowing server state (O-08), and sortable lazy `treegrid` over Thymeleaf (O-07) are all architectural tar pits if adopted as written.

---

## 1. Fact-Check of Claude's Code Claims (8 Concrete Spot-Checks)

| # | Claim (Source) | Verdict | Code-Verified Reality & Exact Lines |
|---|---|---|---|
| **1** | **M-06:** `Esc`/`F2` in `table-expand.js` discards typed text in an expanded row | **CONFIRMED (worse than Claude realized)** | **`F2`:** `table-expand.js:913-938` registers `keys: ['e', 'F2']` with neither `typingGuard: true` nor an `isTypingTarget(event.target)` check. Because `'F2'.length !== 1`, `keymap.js:177-190` (`isUnmoddedSingleCharSeq`) returns `false`, so `keymap.js:247` dispatches `F2` **while typing**, calling `collapse()` (`table-expand.js:924`) → `hideDetail()` → `content.innerHTML = ''` on lazy rows (`table-expand.js:144`).<br>**`Esc`:** `keymap.js:571-584` pops `table-expand.<id>` (`table-expand.js:165-172`) with no typing guard and **without checking `event.defaultPrevented`**. Two live CorpusMinder traces prove it even more severely than Claude stated: (a) `sayt-combobox.js:138-142` hides its dropdown on `Escape` without `stopPropagation()` or `pushLayer()`, so `Esc` bubbles to `keymap.escape` and wipes the expanded row; (b) `ui-field.js:89-95` calls `event.preventDefault(); cancelEdit(el)` (popping its own `ui-field.<id>` layer at line 69) without `stopPropagation()`, so `keymap.escape` fires on the **same keypress**, pops `table-expand.<id>`, and wipes the row! `docs/rules-index.md:242` (`UI-KEY-13`) also literally specifies outside-in order (*"expanded row, then edit mode"*). |
| **2** | **M-04:** `row-cursor.spec.js:120` locks in first `j` landing on 2nd row; dates/numbers/glyphs get `tabindex="0"` (~160 tab stops/table) | **CONFIRMED** | **`row-cursor.spec.js:116-126`:** Literally asserts `await page.keyboard.press('j'); expect(await focusedRow(page)).toBe(1);` (0-indexed row 1 = **second** row). Caused by `table-expand.js:401` (`tables.length === 1 ? tables[0] : null`), `:434-435` (`entered: false`), and `:501-504` (`at = -1`, `next = 0 + 1 = 1`). Confirmed too that on 1-table pages `ArrowDown` with nothing focused calls `event.preventDefault()` (`:876`), stealing page scroll, whereas multi-table pages restrict entry to `j`/`k` and land on row `0` (`:436, :877`).<br>**`tabindex="0"` explosion:** Confirmed in `TableModel.kt:208, 216` (`Cell.badge`), `:385` (`dateStacked`), `:406` (`dateSpan` for `agoCompact`/`dateCompact`), `:447, 455` (`Cell.number`), `:475` (`textIcon`), plus `glyph.html:15, 27`, `visibility.html:35`, `taxonomy.html:26, 36, 46, 56`. Combined with per-row expand button (`table.html:264`), label link (`:284`), popout link (`:333`), and optional checkbox (`:230`), a 20-row table with 5 informational cells has **160–180 tab stops**, while `<tr tabindex="-1">` (`table.html:218`) is unreachable by Tab. |
| **3** | **M-03:** `frame.js` auto-focuses on row click when main < 1100px with no saved pref, and loses focus when pressing Focus button | **CONFIRMED** | `frame.js:37` sets `DEFAULT_AUTO_MAX = 1100`; `frame.js:254-262` defaults `autoMode()` to `'narrow'`; `frame.js:295-300` enables auto-focus whenever `mainWidth() < 1100` (which is true on **every** 1280px desktop with a 256px sidebar!). Fires on clicks inside `[data-frame-focus-on="drill"\|"select"\|"work"]` (`frame.js:409-419`). `frame.css:84` unconditionally hides `[data-frame="details"]` even if the click just loaded into it. `frame.css:100` sets `display: none` on `[data-frame="focus-toggle"]` while `frame.js:213-230` (`setFocus`) never transfers focus to `[data-frame="focus-exit"]` (or back on exit), dropping focus to `<body>`. Also confirmed: `docs/rules-index.md:53` (`UI-FRM-13`) still names `frame.focus` as persisted, contradicting `frame.js:8-9` and `frame.html:18-22`. |
| **4** | **M-12:** `panel.html` renders 16px bold titles while `UI-PNL-10` says 14px; Charcoal `--line`/`--line-strong` nearly identical | **PARTIALLY TRUE (diagnosis & fix are BACKWARDS)** | **Facts confirmed:** `panel.html:152-156` renders `text-base font-bold text-ink` (16px, weight 700); `docs/rules-index.md:162` (`UI-PNL-10`, dated 2026-10-22) still says `"14px semibold"`; `docs/rules-index.md:172` (`UI-DET-01`) says entity title is `16px semibold`; `themes.css:226, 228` sets Charcoal `--line: #86867D` vs `--line-strong: #7A7A70` (and `honey-gold` `:548, :550` is `#9D875B` vs `#9C8559` — 1 RGB step).<br>**Why Claude's fix is WRONG:** Claude proposes downgrading panel titles to `14px semibold` (`weight 600`). That **directly fails the live CI Playwright gate `tests/js/specs/washed-out.spec.js:16, 19, 82-85`**, which requires `headingWeight >= 700` AND `headingScale >= 1.1x` body size (`14px` fails against both `14px` body and Claude's own `13px` compact text: `13 * 1.1 = 14.3px`). `UI-GEN-12` (`#242`, `rules-index.md:34`) and `UI-COL-09` (`rules-index.md:299`: `14 body / 16 section heads / 20 page title`) already settled panel headings at 16px bold; the stale lines are `UI-PNL-10` (`14px`) and `UI-DET-01` (`16px` entity title instead of `20px`). |
| **5** | **M-13:** `tabs.html` places extra controls inside `role="tablist"` | **CONFIRMED** | `tabs.html:32-33` opens `<div th:id="${tabs.id}" role="tablist" ...>`. `tabs.html:107-109` renders `<div th:if="${aside != null}" ...><th:block th:insert="${aside}">` **inside** that `role="tablist"` before `</div>` at line 110 — violating WAI-ARIA `tablist` owned-element rules. Also confirmed: `tabs.html:62-64` puts `role="tab"` on `<a th:if="${item.isLink}">` full-page navigation links instead of `<nav>` + `aria-current="page"`. (However, Claude's visual fix for active tabs is wrong — see §2.4.) |
| **6** | **Pass 2:** `table-search.js` missing on `forum-work.html` / `forum-inputs-filters.html`, breaking live suggestions | **CONFIRMED (live production bug)** | `fragments/forum-work.html:23` and `fragments/forum-inputs-filters.html:16` both call `oconeco/table-search :: field(..., '/forums/' + forumId + '/inputs/suggest', ...)`. Full grep of `corpusminder-spring/src/main/` confirms `table-search.js` is loaded **only** in `pages/corpora.html:121` — NOT in `layouts/main.html:1117-1186`, `pages/forum-detail.html:108-133`, or `pages/forum-inputs.html:1-29`. Filtering works via `filters.js` (`layouts/main.html:1130`), while suggestions, highlighting, `Ctrl+/`, and arrow/Enter jump are completely dead on forum pages. |
| **7** | **Pass 2:** `color-scheme` absent across all themes in BOTH `oconeco-ui-lib` and `corpusminder-spring` | **CONFIRMED** | Full grep across `oconeco-ui-lib/src/main/resources/static/oconeco/css/` and `corpusminder-spring/src/main/resources/static/css/` returns **zero** CSS `color-scheme:` declarations (only `@media (prefers-color-scheme: dark)` queries). Native `<select>` popups, `<input type="date">`, checkboxes, and scrollbars remain light-themed inside `[data-theme="night"]`. |
| **8** | **Pass 2:** `forum-advanced-view` and `forum-detail` collide on `forum-cols`; `layouts/main.html:793` caps pages at `max-w-7xl` | **PARTIALLY TRUE (`forum-cols` claim is WRONG)** | **`max-w-7xl` cap: CONFIRMED.** `layouts/main.html:793` applies `max-w-7xl px-4 sm:px-6 lg:px-8` unless `fullWidth == true` or `userPrefersFullWidth == true`; `UserSettings.kt:75` defaults `layoutMode = LayoutMode.COMFORTABLE`. Also `layouts/main.html:802-820` renders `<footer id="app-footer">` on every page against `UI-FRM-09`.<br>**`forum-cols` collision: WRONG.** Claude flagged this as a *"Possible shared-width bug"* (Pass 2:151) and prescribed **"separate split ids"** in `B2` (Pass 2:184). Reading `fragments/forum-advanced-view.html:56-59` reveals this is an explicit operator feature (**issue `#4201`, operator 2026-12-10**): *"This row is a split row with the same id as the one below the card (`pages/forum-detail.html`, id `forum-cols`, default 70), so the People column (Members, Moderators) starts at the same x as the rail and the two rows resize together."* And `static/js/forum-detail.js:916-942` (`syncSplitRows`) uses a `MutationObserver` specifically to mirror `--oc-split-start` across both rows. Separating the IDs would **regress `#4201`**. |

---

## 2. Pushback on Generic UX Dogma vs. Sean's Power-User Workflow

Claude's Pass 1A leans on generic consumer-app heuristics (Nielsen Norman Group, Hick's Law, recognition-over-recall for walk-up users) in five places where Sean's **daily single-operator workbench** (`UI-GEN-01`) has legitimately different trade-offs.

### 2.1 M-10 (Glyph-Only Columns & Actions): Don't Turn Compact Data Tables into Verbose SaaS Text Soup

**Where Claude is right:**
- **Destructive actions:** Glyph-only Delete is genuinely premature while `oconeco/field` edit-in-place is unfinished and CorpusMinder still has 40 `hx-confirm` sites (Pass 2:36). Destructive actions should show the word "Delete"/"Archive" (or live in `⋯` with a word) until soft-delete + Undo actually covers that entity.
- **Status columns & 16 unlegended content types:** Status (`Running` / `Failed` / `Pending` / `Stalled`) is high-stakes triage signal and warrants a short word (or status dot + word). Sixteen distinct content-type icons (`Cell.contentType`, `themes.css:171-185`) exceed working-memory recognition without an in-page collapsible legend (which Sean himself already opened the door for on 2026-12-18 in `UI-TBL-11`).
- **Keyboard access to glyph labels:** Today focusing a glyph does NOT open its hover card (`hover-card.js:322` bug caught by Pass 1B §3.1) — fixing `focusin` to open hover cards resolves the sighted-keyboard-user complaint without widening columns.

**Where Claude over-corrects:**
- Claude's proposed cap (*"at most two glyph-only columns per table, each with five or fewer values"*) would blow out CorpusMinder's `/corpora`, `/content`, and `/forums` tables by **150–250px of horizontal bloat** by forcing text words into **Visibility** (`Private`/`Public`), **Owner** (`user-28`/`api-client-9` — which Sean explicitly rejected on 2026-12-18 in `UI-TBL-64`!), **Pipeline stages** (`NLP`, `Embedded`, `Text`, `Fragments` — 4–5 narrow columns that fit in `~12rem` total as glyphs vs `~36rem` as words!), and **Notes/Description presence** (`Cell.textIcon`).
- A power user staring at the same 5 apps for hours every day learns a 3-value Owner glyph (person / bot / shared) and 2-value Visibility glyph (purple lock / globe) in **one session**, and gains 20% more primary-title width on every table forever.
- **Better rule:** Keep compact glyphs for **fixed-vocabulary metadata** (Visibility, Owner, Pipeline stage, Notes presence, Content type with optional collapsible Key/Legend), fix `hover-card.js` to open on `focusin` + `24×24px` hit targets, and require **words only for Status and Destructive actions**.

### 2.2 M-01 (Banning Panel Resize Except 1 Primary Table): Over-Swinging from "Everywhere" to "Almost Nowhere"

Claude proposes reversing Sean's twice-asked panel-resize rule (2026-11-12 `cm#2343`, 2026-12-12 `#272`) into a hard ban: *"A page has at most one inner vertical scroller, its primary table or tree. Other panels grow to their content... Only `data-fill` tables, trees and logs are resizable."*

**Why Claude goes too far:**
- CorpusMinder detail pages (`/forums/{id}`, `/content/{id}`, `/corpora/{id}`, `/concepts/{id}`) frequently pair **two** genuinely tall regions on the same page: e.g., a long markdown description/document body or LLM synthesis narrative **above** a sub-table of items/comments/hits, OR Swarm Desk's multi-pane dashboard (which Claude's own Pass 2 `C2` admits needs capped scrollable panels!).
- If a document body or long notes panel is forced to grow unbounded to its full 4,000-word content height, the user has to scroll 6 screens past it to reach the sub-tables and actions below — the exact problem Sean wanted height-resizable cards to solve!
- **Pass 1B's 3-tier content-aware hybrid is strictly better than both today's default AND Claude's blanket ban:**
  1. **Fact grids, forms, settings, filters, short lists (≤10 items):** Natural auto-height (`overflow-visible`, **no** resize, **no** scroll trap). Eliminates 70% of scroll-trapping panels without hurting power users.
  2. **Primary tables & sub-tables (`[data-fill]`):** Viewport-fit with `[data-oc-scroll]` as the single scroller + accessible `6px` bottom `role="separator"` drag handle (arrow keys + double-click reset + `heightPx: 0` clear sentinel).
  3. **Long narrative / markdown / logs / Swarm Desk panels:** Opt-in `resizable = true` (CSS `max-height` cap + same accessible bottom drag bar, clamped to viewport on load).

### 2.3 M-09 (Default Page Size 20 → 50): A Performance Regression Disguised as UX Density

Claude proposes changing `PageSizePolicy.DEFAULT` from `20` to `50` solely to reconcile `UI-GEN-02` (*"≥25 rows visible at 1080p"*) with `UI-PGR-02` (*"default 20"*).

**Why this is a bad call on actual production physics:**
1. **`kdeyoga` already has multi-second click latency:** `docs/operator-corrections.md:30` records Sean's exact words from 2026-12-08 (`#189`): *"On kdeyoga clicks often take several seconds, and 'I can't tell if the app saw it and is processing, or if I mis-clicked.'"*
2. **2.5× server & DOM cost on every single list load, filter keystroke, and sort click:** CorpusMinder index controllers (`CorporaController`, `ForumController`, `ContentController`) hydrate multi-table joins, per-row access/visibility checks, badges, hover-card HTML, and popover `<div popover="auto">` nodes per cell (`TableModel.kt:209, 387, 397, 448`). At 50 rows × 6 hover-card cells = **300+ popover DOM nodes** per table render, plus `table-expand.js:557-564`'s `clipIsCutOff()` running `querySelectorAll('*')` and layout reads across every cell on every resize!
3. **Zero user friction to go larger when wanted:** `UI-PGR-05` already puts a 1-click `Rows` selector (`10/20/50/100/200`, plus `500/1000` for `POWER_USER+`) directly in the pager bar, and saves it per user per view (`user_view_prefs`).
4. **Right fix for the M-09 contradiction:** Keep `PageSizePolicy.DEFAULT = 20` (and `RAIL_DEFAULT = 10`), **delete** the stale `"≥25 rows at 1080p"` prose from `UI-GEN-02`, drop stacked 2-line dates on one-line rows (keeping `Cell.dateCompact`), and align `table.html:234, 309` to `13px` (`0.8125rem`) for compact mode.

### 2.4 M-13 (Active Tab Styling): Claude Directly Reverts Sean's 8-Day-Old Ruling

Look at the timeline in `docs/oconeco-ui-policy.md:718` and `docs/operator-corrections.md:26`:
- **2026-12-20 (8 days ago):** Sean explicitly complained about washed-out forum tabs in CorpusMinder (`forum-advanced-view.html:81-85`), which ALREADY used **`bg-surface` + `border-t-2 border-t-warn` + `font-semibold`** (a tinted active fill joined to the panel with a colored accent top edge!). Sean said `"make 'active tab' more visible"` and mandated a **solid high-contrast fill (`bg-accent text-accent-ink font-semibold`, ≥ 3:1 vs the tab strip)**.
- **Claude's M-13 prescription:** *"Use a `--tab-active` fill joined to its panel, with a 3px accent edge and semibold ink."*
- **That is literally the exact pattern Sean rejected 8 days ago** (2px→3px border is not a meaningful difference against `bg-band`/`bg-surface`)! Worse, Claude marks M-13 as *"Reverses a prior ask: NO."* — factually false.

**How to solve Claude's legitimate concern WITHOUT reverting Sean's visibility demand:**
- Claude's real insight is that using `--accent` for **both** solid primary buttons (`btn-primary`) and active tabs can make a tab strip look like a primary CTA when both appear near each other.
- Instead of weakening active tabs back to a washed-out light fill + 3px border, keep the **≥ 3:1 solid fill** Sean demanded, using either:
  - **Option A:** Keep `bg-accent text-accent-ink` (since working pages have at most **one** `btn-primary` per `UI-TBL-63`, collision is rare and visual salience is unmistakable), **OR**
  - **Option B:** Introduce a dedicated **high-contrast dark/neutral solid token** `--tab-active-bg` / `--tab-active-ink` (e.g., Charcoal `--ink` `#1B1E22` fill with `#FFFFFF` text — `12:1` contrast vs `--band` — reserving `--accent` strictly for primary CTAs and selected rows).
- Meanwhile, DO adopt Claude's two real ARIA fixes on `tabs.html`: move `aside` outside `role="tablist"` (`tabs.html:107-109`), and use `<nav>` + `aria-current="page"` for page-navigating `item.isLink` tabs (`tabs.html:62-81`).

### 2.5 M-05 (Retiring `?` Ask Prefix & `Ctrl+K` Always Opening `All`): Fixing a Non-Existent Collision While Breaking a Fallback

- **Retiring `?` as the Ask prefix inside the omnibar:** Claude claims `?` collides between "Help outside inputs" and "Ask inside the omnibar". **There is zero collision in code or UX:** `keymap.js:184-185, 247` suppresses `Shift+?` whenever focus is in an `<input>` (such as the omnibar). Meanwhile, `UI-OMN-13` (`docs/rules-index.md:272`) explicitly designates `/` then `?` as the **always-working fallback** for Ask because `Ctrl+J` shadows Chrome/Firefox Downloads on Linux! Prefix characters (`>` Command, `?` Ask, `#` Search, `=` Glossary in `command-palette.js:178-190`) are standard power-user omnibar ergonomics (Firefox/Chrome address bar, VS Code, Obsidian). Keep `?`.
- **Changing `Ctrl+K` to always open `All`:** Claude is **right** that `UI-FRM-06` (sidebar button: *"Go to page or action… (Ctrl+K)"*, frozen Command) contradicts `command-palette.js:5428` (`Ctrl+K` reopens `heuresisSaved.tab`, which might be Ask or Web). **However**, Claude's fix (*"Always open All"*) makes `Ctrl+K` a duplicate of `/` (`UI-OMN-04`) and STILL violates `UI-FRM-06`! Better options:
  - Either make `Ctrl+K` always open **Places** (frozen Command, matching `UI-FRM-06` & VS Code/Linear), keep `/` = **All**, and let clicking the header launcher reopen `heuresisSaved.tab`;
  - Or keep `Ctrl+K` = last tab (Sean's Q3 ruling) and update `UI-FRM-06`'s sidebar button label/behavior to match (`data-heuresis-tab="places"` on the button, without claiming `Ctrl+K` freezes Command).

---

## 3. Hidden HTMX / Thymeleaf / Spring Boot Feasibility Traps in Claude's Proposals

### 3.1 O-05 ("Select all 1,284 matching" Posting Filter Query): Backend Security & Stale-Mutation Trap

Claude suggests adding Gmail-style *"20 on this page selected · Select all 1,284 matching"*, posting the filter query instead of row IDs, rated **"Effort: Medium"**.

**Why this is actually Effort: XL and dangerous across 5 Spring Boot apps:**
1. **Controller mismatch across the entire codebase:** Every existing bulk endpoint in CorpusMinder (`ForumResearchPacksController.kt:373`, `AdminResearchPacksController.kt:383`, `AdminContentLocateController.kt:140`, `AdminNavigationController.kt:315`, `AdminTermTriageController.kt:363`) accepts an explicit `ids: List<Long>` list and loads/checks authorization per ID. None accepts arbitrary filter query DTOs.
2. **Duplicated query + ACL + Solr/SQL divergence:** List pages query via Solr, pgvector, or complex multi-join specs with per-forum/per-user visibility filters. Re-executing a filter query inside a write `@Transactional` POST endpoint forces every bulk handler to mirror the exact read query and ACL predicates — any drift silently mutates unauthorized or unintended rows.
3. **Stale-filter hazard (silent data corruption):** Between GET render and POST click, background crawlers/agents/users can add or modify rows matching the filter query. The user thinks they archived 1,284 rows they previewed; the server mutates 1,310 rows including brand-new ones.
4. **Undo-ledger & transaction blow-up on `kdeyoga`:** `UI-FRS-09` records every bulk action in `edit_event` under one `group_id`. Running a synchronous HTMX POST over 10,000+ rows blocks a web thread, risks transaction timeout, and blows past `edit_event` batch expectations — unless converted into an async `JobProgress` background job, which is no longer a simple HTMX table swap.

**Safe alternative:** Adopt the **good** parts of O-05 (docked/overlaid bulk bar that never shifts rows down, `Shift+↑/↓` and Shift-click range selection, focus return after bulk swap) and rely on `PageSizePolicy` (`100`/`200`, or `500`/`1000` for `POWER_USER+`) for large explicit ID batches. Only build query-backed bulk jobs as explicit async `JobProgress` actions on specific admin screens where truly needed.

### 3.2 O-08 (4-Tier Precedence with `sessionStorage`): Split-Brain + SSR FOUC Trap

Claude proposes: **URL → this window (`sessionStorage`) → server (`PanelState`) → default**, to solve two windows of different widths sharing one saved layout.

**Why adding `sessionStorage` into layout precedence is a trap:**
1. **Guaranteed FOUC / layout jump on every page load:** Server-side Thymeleaf renders `FrameState.htmlClass` (`frame.html:17`), `panel.html:131-133, 181-182` (`th:hidden`, `th:style="height: ..."`), and `split.html` (`--oc-split-start`) before first paint. The server **cannot read `sessionStorage`**, so any `sessionStorage` override can only apply after JS loads — re-introducing the exact sidebar/panel layout flash that Pass 2 line 148 criticizes CorpusMinder's `layouts/main.html:938-1021` for!
2. **Cross-tab split-brain:** Open Tab A and Tab B. In Tab A, fold a panel or widen the rail → saves to server `PanelState` AND Tab A's `sessionStorage`. Navigate in Tab B → Tab B's stale `sessionStorage` **beats the freshly saved server `PanelState`**, so your saved preference appears mysteriously ignored in Tab B (and in Firefox/Chrome, middle-click / `target="_blank"` behavior for copying `sessionStorage` differs from opening a new tab!).
3. **Violates `UI-PNL-05` / `UI-TBL-23`:** The policy explicitly restricts client-side storage to throwaway state (like `frame.js`'s 15-second `KEY_DRILL` handoff or `bfcache` mirror).

**Clean alternative:** Keep **URL → Server (`PanelState` / `user_view_prefs`) → Default** (strictly 3 tiers, zero SSR flash). Solve the multi-monitor width problem at the source:
- Clamp rendered `heightPx` to viewport on load without overwriting the DB value (Pass 1B §2.2).
- Enforce a `min-width: 16rem` floor on the right rail in `split` (Pass 1B §1.3).
- Add a page-level **Reset layout** action (clearing saved `heightPx`/`widthPct` overrides via `heightPx: 0` sentinel) and **Named Views** (saved query + presentation bundles, which ARE genuinely high-value!).

### 3.3 O-07 (Sortable Lazy `treegrid`): Over-Engineered for Server-Rendered Thymeleaf/HTMX

Claude proposes building lazy child fetching + sibling-scoped sorting + `aria-setsize`/`aria-posinset` directly into `oconeco/table` tree mode.

**Hidden complexity in `oconeco-ui-lib`:**
- `TableModel.kt` + `table-tree.js` assume a pre-ordered flat list of `TableRow(depth)` rendered in one `<tbody>`, with pure client-side `hidden` toggling (`UI-TBL-46`/`UI-TBL-47`).
- Injecting lazy children via HTMX `hx-swap="afterend"` on a `<tr>` breaks:
  1. `table-expand.js`'s `activeIndex`, `restoreExpandedState`, and `rowIdFromElement` tracking across dynamically inserted rows;
  2. `TreeRows.keepMatchesWithAncestors` search/filter (you cannot filter unloaded descendants client-side, so every search requires a separate recursive PostgreSQL CTE anyway);
  3. Sibling-scoped sorting requires server-side recursive CTEs with `ARRAY` sort keys (`ORDER BY path_sort_key`), which cannot use Spring Data `Pageable` `Sort` cleanly;
  4. Multi-thousand-node ontology workspaces like CorpusMinder's `/concepts` also need drag-and-drop reparenting, multi-column lazy scrolling, and instant tree filtering — which **Wunderbaum** already provides.

**Pragmatic split:** Keep `oconeco/table` tree mode fast, simple, and synchronous for small-to-medium bounded hierarchies (`/forums?view=tree`, `/corpora/{id}`), fixing only its real a11y gaps (M-04 single roving `tabindex="0"` + `Home`/`End` + `aria-posinset`/`aria-setsize`). **Explicitly bless Wunderbaum as a documented exception** for `/concepts` (and any 1,000+ node ontology tree), rather than turning `oconeco/table` into a half-baked JS treegrid framework.

### 3.4 Pass 2 CorpusMinder Subtleties: `/` + `/dashboard` Merge (`B12`) & `D1` `split :: row`

1. **`B12` (`/` + `/dashboard` merge) has an infinite-redirect trap and missed product intent:**
   - `SearchHomeController.kt:26-29` is `permitAll` (`SecurityConfig.kt:357`) and executes `val user = ... ?: return "redirect:/dashboard"` specifically to bounce anonymous visitors onto `/dashboard`'s Spring Security login gate. Blindly adding a redirect from `/dashboard` → `/` creates an **infinite redirect loop** for unauthenticated traffic unless `SecurityConfig.kt` and `SearchHomeController.kt` are refactored together.
   - `SearchHomeController.kt:13-15` also documents that `/` is a **deliberate exception** to the dense-table rule (issue `#2204`, Google-like search home) with `via=HOME_*` signal tracking (`user_signals.via`).
   - `DashboardController.kt:68-180` carries substantial non-trivial functionality Claude skipped: ambient `forumId`/`contextId`/`templateId` Quick Search cascade (`:80-112`), lazy HTMX `/dashboard/stats` (9 entity counts + 2 GROUP BYs, `:175`), ADMIN-only `All Searches` tab (`:139-141`), and per-user `runCountSubtleMax`/`runCountHighlightMin` (`UserSettings.kt:101-111`).
   - **Verdict:** Retire `UserPanelPreference` (`/prefs/panel/{id}` + `panel-collapse.js`) by migrating those 3 dashboard cards onto `oconeco/panel` + `PanelState`, and point `/dashboard`'s Quick Search at `/discover` — **without** blindly killing `/dashboard` or breaking `/` until usage logs (`user_signals.via`) are checked.

2. **`D1` (`split :: row`) + `B2` (`forum-detail`) misses two real CorpusMinder requirements:**
   - As proven in §1 (#8), separating `forum-cols` in `B2` breaks `#4201`'s synchronized 2-row column alignment (`forum-advanced-view.html:56-59`, `forum-detail.js:916-942`). Instead, `split.js` itself should natively synchronize width across rows sharing a `data-oc-split` ID (retiring `forum-detail.js:921-942`'s `MutationObserver` hack!), while allowing `collapsible=false` on secondary synchronized rows so only the main rail shows a collapse stub.
   - Claude's 5-arg `split :: row(id, defaultPct, main, rail, railTitle)` omits `minPct`/`maxPct` (required by `concept-builder.html:37`, which sets `20..70`), omits `dockable` (`side`/`below` required by `#273`), and forces 500-line blocks (`forum-advanced-view.html`) into the exact `th:fragment` + `th:if="${false}"` dummy wrapper pattern Claude criticized in `C1`! `oconeco/split` should accept a Kotlin `SplitModel` (matching `PanelModel`/`TableModel`) or keep clean `handle` + wrapper options for massive templates.

---

## 4. Where Claude Beat Gemini (Mandatory Concessions for Synthesis)

Pass 1B missed the following real, verified findings from Claude's Pass 1A and Pass 2. **All 8 must be adopted into the final synthesis:**

1. **M-06 (`Esc`/`F2` data loss in expanded rows):** Pass 1B completely missed `table-expand.js:913` (`F2` lacking `typingGuard`) and `keymap.escape` (`keymap.js:571-584`) ignoring `event.defaultPrevented` / wiping lazy row `innerHTML` (`table-expand.js:144`). Highest-severity daily bug found in the entire audit.
2. **M-04 (First `j` lands on 2nd row + ~160 informational `tabindex="0"` stops + 1-table `ArrowDown` scroll hijack):** Pass 1B caught `tr[tabindex="-1"]`, but missed `row-cursor.spec.js:120`'s off-by-one `j` bug and the massive tab-stop pollution emitted by `TableModel.kt` (`dateCompact`, `dateStacked`, `number`, `badge`, `textIcon`) and `glyph.html`/`visibility.html`.
3. **M-03 (Auto-focus defaulting to `narrow` <1100px + Focus button dropping keyboard focus):** Pass 1B audited `frame.js` in detail yet missed both that auto-focus fires unexpectedly by default on 1280px laptops and that `setFocus()` drops focus to `<body>` when `focus-toggle` goes `display: none`.
4. **M-08 (Decoupling query state from presentation preferences in `UI-TBL-24`):** Clean, high-leverage UX correction Pass 1B didn't consider — opening a filtered link (`?status=open`) should preserve saved columns, column order, density, and page size unless explicitly overridden in the URL.
5. **Pass 2 live defect (`table-search.js` missing on forum pages):** Immediate 1-line PR fix (`layouts/main.html` loading `table-search.js` and `tabs.js`) that restores dead forum search suggestions right away.
6. **Pass 2 missing `color-scheme` CSS property:** Zero-cost high-impact fix across all 9 themes in `themes.css` (`color-scheme: light` / `color-scheme: dark`), likely fixing part of dark-mode `CM-02` native select/datepicker contrast failures. Pass 1B missed this completely.
7. **Pass 2 CorpusMinder shell & lint gaps:** Catching `layouts/main.html:793` (`max-w-7xl` default cap from `UserSettings.kt:75`), the omnipresent footer (`:802-820`), the localStorage sidebar (`:938-1021`), and the `hand_built_card` lint regex blind spot (`bg-surface rounded-lg shadow-sm p-6`) gives us an immediate Tier 0 CorpusMinder cleanup list.
8. **Pass 1A Charter conflict-precedence rule & O-11 colour/signal budget:** *"don't lose user work › accessible & keyboard-operable › predictable › recognisable › dense › attractive"* plus capping distinct simultaneous colour families per view directly sharpen `#261`'s 1-page Charter.

---

## 5. Summary Verdict Table for Pass 4 Synthesis

| Claude Item | Verdict | Adjustment Required |
|---|---|---|
| **M-06** (`Esc`/`F2` data loss) + **O-03** | **ADOPT (P0)** | Also fix `keymap.escape` checking `event.defaultPrevented`, `sayt-combobox.js:138` (`stopPropagation`), and `ui-field.js:90` (`stopPropagation`). |
| **M-04** (1 tab stop/table, fix first `j` & `ArrowDown`) | **ADOPT (P0)** | Pair with Pass 1B's `hover-card.js` `focusin` fix so removing `tabindex="0"` from cells doesn't strand keyboard users (`i` on focused row shows cell/row detail). |
| **M-02 / O-01 / D1** (Standalone right-rail collapse) | **ADOPT — MODIFY** | Use Pass 1B's `PanelState.open` + `widthPct` + `placement` (`#273`), native multi-row split sync (`#4201`), `minPct`/`maxPct`, and collapsed right-edge stub. Do **not** separate `forum-cols` in `B2`. |
| **M-03** (Auto-focus default off + focus handoff) | **ADOPT (P0)** | Move focus between `focus-toggle` and `focus-exit`; fix stale `UI-FRM-13` prose (`frame.focus`). |
| **M-08** (Query vs presentation pref split) | **ADOPT** | Apply cleanly in `TableModelBuilder` / `UserViewPrefs`. |
| **Pass 2 A2, A3, A4, A5, A6** (`color-scheme`, shell width/footer, `table-search.js`, lint gate) | **ADOPT** | Ship `A5` (`table-search.js` + `tabs.js`) immediately as a hotfix PR; consolidate `A6` into `check.mjs` AST linter (Pass 1B §5.2). |
| **M-01** (Ban resize except 1 table) | **MODIFY** | Use Pass 1B's 3-tier hybrid (auto-height on fact/form cards; opt-in bottom drag bar on narratives/logs; viewport-fit + bottom drag bar on primary/sub-tables). |
| **M-10** (Cap glyphs at 2 cols / ≤5 values) | **MODIFY** | Require words for **Status** and **Destructive actions**; keep compact glyphs for Visibility, Owner, Pipeline stages, and Content types (with collapsible legend + `focusin` hover cards). |
| **M-12** (`14px semibold` panel titles) | **REJECT title downgrade; KEEP border fix** | Keep `16px bold` (`text-base font-bold`) per `UI-GEN-12` / `UI-COL-09` / `washed-out.spec.js`; raise entity page titles (`UI-DET-01`) to `20px`; fix stale `UI-PNL-10` prose and widen `--line` vs `--line-strong` separation. |
| **M-13** (Subtle `--tab-active` + 3px border) | **REJECT visual rollback; KEEP ARIA fixes** | Preserve Sean's Dec 20 ≥3:1 solid active fill (either `bg-accent` or a dedicated dark solid `--tab-active-bg`); move `aside` outside `role="tablist"` and fix `<a>` nav tabs. |
| **M-09** (Default page size 20 → 50) | **REJECT** | Keep default `20` (`kdeyoga` latency + DOM/popover cost); delete stale `"≥25 rows"` from `UI-GEN-02`. |
| **M-05** (Retire `?` prefix; `Ctrl+K` → `All`) | **REJECT as written** | Keep `?` Ask prefix (`UI-OMN-13` fallback, zero collision); resolve `Ctrl+K` vs `UI-FRM-06` by mapping `Ctrl+K` to `Places` or aligning `UI-FRM-06` copy. |
| **O-05** (Filter-query bulk POST) | **REJECT query POST; KEEP UI fixes** | Adopt non-shifting bulk bar + `Shift+↑/↓` + Shift-click; keep explicit ID POSTs. |
| **O-08** (`sessionStorage` precedence tier) | **REJECT `sessionStorage`; KEEP Named Views & Reset** | Keep 3-tier URL → Server → Default to avoid SSR FOUC and cross-tab split-brain; solve multi-monitor via viewport clamping + Reset layout. |
| **O-07** (Sortable lazy `treegrid`) | **REJECT lazy/sortable; KEEP a11y fixes** | Bless Wunderbaum for `/concepts`; keep `oconeco/table` tree mode simple + fix roving tabindex / `Home`/`End`. |
| **Pass 2 B12** (Redirect `/dashboard` → `/`) | **REJECT naive redirect** | Migrate `UserPanelPreference` → `PanelState` & point Quick Search to `/discover`; do not create an anonymous redirect loop via `SearchHomeController.kt:29` without auth/telemetry review. |
