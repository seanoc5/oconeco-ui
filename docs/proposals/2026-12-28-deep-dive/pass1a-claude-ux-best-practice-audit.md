# Pass 1A: Cold-Eye UX Best-Practice Audit (Claude Opus)

## 1. Executive Assessment (Top-Line Diagnosis)

**The foundations are strong, but the system is over-specified, and several defaults you asked for work against the keyboard-first, dense experience you want.** The worst problems are in interaction, not looks:
- Every panel is its own scroll box.
- Tables have far too many tab stops.
- The right rail can't be closed on its own.
- `Esc` or `F2` can throw away text you are typing.

**Basis:** I read the policy, rules index, corrections log, skill, and the shared panel, split, frame, table, tree, tabs, hover-card, bulk-select and keymap source. I ran no browser, tests or screen reader. "In code" means I read it, not that I watched it happen. I did not check app-level overrides. Browser and htmx facts without a file reference are from general knowledge.

### What OconEco gets genuinely right

- **One keyboard registry** (UI-KEY-01, `keymap.js`). It drives dispatch, the `?` overlay and the `<kbd>` hints, and it refuses reserved browser combinations. Most internal tools never get this far.
- **Honest waiting states** (UI-JOB-01 to UI-JOB-06, UI-TPL-10). Separating "slow" from "stuck", with verifiable progress, beats the usual spinner.
- **Undo over confirm, with its own ledger** (P6, UI-FRS-09). This is the right model, though the audit below shows the apps are not there yet.
- **Contrast tested on rendered panels** (P3 "washed-out" check). Few teams measure the result instead of the token.
- **A dated log of why each rule exists.** It is valuable, but it is in the wrong place (section 4).

### The five biggest systemic debts

1. **Local fixes became global defaults.** One bad page led to "resize on every panel", "borders on every panel" and "expose all filters".
2. **The mouse and keyboard models were built separately.** Rows can't be reached with Tab, while many decorative cells can.
3. **Layout state is remembered too literally.** Pixel heights follow you across screens, and nothing resets them.
4. **Signals are compressed past recognition.** Type, owner, visibility, stage and actions are all small glyphs, and blank cells carry several meanings.
5. **Prose has outrun adoption.** The December corpusminder audit found about 1 route in 3 using any shared piece, and 21 of 287 using the shared panel. More rules will not fix that.

## 2. Operator Asks & Rules Misaligned with Best Practice (or Fighting Each Other)

### M-01: Height resize and viewport-fit on every panel
- **Cited:** UI-PNL-03 and UI-PNL-14 (2026-12-12, #272), first asked 2026-11-12; UI-TBL-31.
- **Today:** Every panel body gets `resize-y overflow-auto` and a cap of 95% of the window. A dragged height always wins.
- **Why it hurts:**
  - **Scroll capture:** On a page of several panels, the wheel scrolls whichever panel is under the pointer. An expanded row can add another scroller inside the panel.
  - **Handle ambiguity:** The browser grip is about 15px, in the same corner as the pager's Next button.
  - **No keyboard route:** The native grip can't be focused, which conflicts with P4 "the mouse is optional" and arguably WCAG 2.1.1.
  - **Jitter:** The cap is recalculated after window resizes, swaps and folds, so neighbours can move.
- **Resolution: Refine.** Replacement rule: *"A page has at most one inner vertical scroller, its primary table or tree. Other panels grow to their content and page or truncate long lists. Only `data-fill` tables, trees and logs are resizable, using a focusable separator with arrow keys and double-click reset."* Leave scroll chaining on, because `overscroll-behavior: contain` would make the trap worse.
- **Severity: High. Reverses a prior Sean ask: YES** (2026-11-12, 2026-12-12).

### M-02: The right rail can be resized but not closed
- **Cited:** UI-PNL-04 (2026-12-12), UI-FRM-10 (2026-10-31), UI-FRM-13 (2026-12-09).
- **Today:** UI-FRM-10 says the right column "can close". In code, the splitter clamps the main column to 30–80%, so the rail never goes below about 20%. Only Focus mode hides it, and that hides the left menu too.
- **Why it hurts:**
  - VS Code and JetBrains treat each side region as its own toggle. Here, "more room for the table" costs you navigation.
  - The WAI-ARIA window-splitter pattern uses Enter to collapse and restore. `split.js` handles arrows, Home and End only.
  - The handle is 8px wide, and pointer users have no way to set a width without dragging (WCAG 2.5.7).
- **Resolution: Refine.** Replacement rule: *"The rail has three independent controls: width, open/closed, and Focus mode as a temporary overlay. Leaving Focus restores the rail's own state."* See O-01.
- **Severity: High. Reverses a prior ask: NO.** It completes UI-FRM-10.

### M-03: Focus mode switches itself on
- **Cited:** UI-FRM-13 (2026-12-09, #196); policy §8, refined 2026-12-18 (#273).
- **Today:** With nothing saved, clicking a marked row or link enters Focus mode when the main area is under 1100px. Esc does not exit.
- **Why it hurts:**
  - A click on a row changes the whole frame. That breaks NN/g's "user control" and "consistency" heuristics.
  - Nothing in `frame.js` stops it hiding the details rail that the same click just filled.
  - The Focus button hides itself when pressed, and the script never moves focus, so keyboard focus is lost.
  - UI-FRM-13 says state is saved in `frame.focus`. The code and policy §8 say pages always load in full view.
- **Resolution: Refine.** Default auto-focus to **off**. Keep the button and `Ctrl+Shift+\`. On entry, move focus to Exit focus; on exit, return it.
- **Severity: High. Reverses a prior ask: PARTLY.** You asked for Focus mode. I would reverse only the automatic default.

### M-04: The table's keyboard model
- **Cited:** UI-KEY-15 to UI-KEY-18, UI-KEY-21, UI-TBL-28 (2026-11-28), UI-TBL-56 (2026-12-09).
- **Today, in code:**
  - Rows are `tabindex="-1"`, so Tab never lands on a row.
  - Dates, compact numbers and glyph cells are each `tabindex="0"`. So are the expand button, label link and pop-out link by nature.
  - On a one-table page, the first `j` lands on the **second** row, and `row-cursor.spec.js:120` locks that in. On a multi-table page it lands on the first.
  - On a one-table page, `ArrowDown` with nothing focused is taken from page scrolling. The multi-table test forbids exactly that.
  - `Shift+↑/↓` range selection (UI-KEY-18) is not in the library.
- **Why it hurts:**
  - A 20-row table with five such cells has about 160 tab stops. The APG grid pattern has one, with arrows inside.
  - There are too many ways to act on a row: glyph, row click, `e`, `F2`, label, pop-out, Enter and `o`. Glyph, row, `e` and `F2` all expand; label, pop-out, Enter and `o` all open.
- **Resolution: Refine.** Replacement rule: *"A table is one tab stop. The last-used row, or the first, has `tabindex="0"`. Arrows and `j`/`k` move between rows, and `→` enters the row's controls. Informational cells are never tab stops; `i` shows their detail. Arrows act only when focus is in the table."* Add `role="grid"` only once cell navigation really exists. Keep the row click and label link, and make the pop-out column opt-in.
- **Severity: High. Reverses a prior ask: PARTLY.** Only the pop-out on every row (2026-12-09).

### M-05: Shortcut meanings and collisions
- **Cited:** UI-KEY-03, UI-KEY-06, UI-KEY-08, UI-KEY-09, UI-FRM-06; policy §4 (2026-10-07, 2026-12-09).
- **Today and why it hurts:**

| Key | Problem | Resolution |
|---|---|---|
| `Ctrl+K` | The sidebar button promises frozen Command mode. In Heuresis apps the key reopens the last tab, which may be Ask or Web. That breaks muscle memory. | Always open All |
| `/` | Shadows Firefox Quick Find. Policy says shadowed keys must be recorded, and this one is not. | Keep and record |
| `?` | Help outside inputs, but Ask inside the omnibar. | Keep for help; retire as the Ask prefix |
| `Alt+←/→` | Shadows Back and Forward while the dialog is open. | Retire; arrows on a focused tab already work |
| `j k x e o i f v z [ ]` | Single letters clash with speech input, and screen readers in browse mode intercept many of them. | Keep; add one "single-key shortcuts" switch |

- **Standard:** WCAG 2.1.4 needs a way to turn off, remap or limit single-key shortcuts to focus. UI-KEY-03 remapping can satisfy it, but only in apps that ship the settings page. The library also depends on a hand-maintained list of actions for that page.
- **Severity: Medium. Reverses a prior ask: YES** for `Ctrl+K` (Q3), the `?` prefix (Q4) and `Alt+←/→` (2026-12-09).

### M-06: `Esc` and `F2` can discard text being typed
- **Cited:** UI-KEY-13, UI-KEY-17, UI-KEY-05 (2026-10-07, 2026-11-19).
- **Today:** UI-KEY-13 closes the expanded row *before* edit mode, which is outside-in. In `table-expand.js`, `F2` has no typing guard, and `Esc` always runs the row's close handler. For lazily loaded rows, closing empties the row's content.
- **Why it hurts:** You type a note in an expanded row, press `Esc` to dismiss a suggestion, and the form is gone. This breaks error prevention in the one place users type most.
- **Resolution: Refine.** Replacement rule: *"Esc unwinds innermost first: suggestion list, then field edit, then row. A row with unsaved input never closes without saving or offering to restore it. `F2` does nothing while typing."*
- **Severity: High. Reverses a prior ask: NO.** Treat it as a bug and reproduce it first.

### M-07: Server-saved micro-layout
- **Cited:** UI-PNL-05 (2026-11-07), UI-PNL-14 (2026-12-12), UI-TBL-23.
- **Today:** Every fold, width and height is saved per user. Heights are absolute pixels. `panel.js` states that a saved height is not re-trimmed on load, and it has no reset.
- **Why it hurts:**
  - A 900px panel set on a large monitor stays 900px on a 768px-high laptop, exempt from the viewport cap.
  - An accidental 3px drag permanently turns off automatic fit for that panel.
  - Saves fail silently, so "remembered" is not reliable.
- **Resolution: Refine.** Replacement rule: *"Save intent, not pixels. Fold state and rail width persist everywhere. Height is stored as a share of the window, clamped on load, and cleared by double-click. Every page has Reset layout."*
- **Severity: High. Reverses a prior ask: PARTLY** ("saved always wins", 2026-12-12).

### M-08: Any URL parameter switches off all saved preferences
- **Cited:** P7, UI-TBL-24 (2026-10-08).
- **Today:** A request with *any* table parameter ignores every saved preference, including columns, density and page size.
- **Why it hurts:** Following a shared link to `?status=open` loses your column layout. The rule correctly stops one tab's filters leaking into another, but it treats *what I am looking at* and *how I like to look* as one thing.
- **Resolution: Refine.** Replacement rule: *"Query state (filter, sort, page, engines) comes only from the URL once any query parameter is present. Presentation (columns, order, density, page size) comes from saved preferences unless the URL names it."*
- **Severity: Medium. Reverses a prior ask: YES** (2026-10-08).

### M-09: Density rules that cannot all be true
- **Cited:** UI-GEN-02, UI-GEN-03, UI-PGR-02 (2026-12-12), UI-TBL-17 (2026-12-08), UI-TBL-27 (2026-11-19).
- **Today:**
  - Data pages must show at least 25 rows at 1080p, but the default page has 20.
  - Stacked two-line dates are the default, but collapsed rows must be exactly one line.
  - The policy says tables use 12.5px text, but the shared table uses Tailwind's `text-sm`, normally 14px.
  - A 34px "comfortable" row is specified, but I found no density setting in the library.
- **Why it hurts:** Agents must choose which rule to break. The 28px row itself is sound and the code achieves it. Tufte and Few argue for removing non-data ink, not for the smallest type.
- **Resolution: Refine.** Replacement rule: *"Compact is 28px with 13px text, comfortable is 34px with 14px. Main tables default to 50 rows, rail tables to 10. Dates are one line; relative or absolute is a column choice."*
- **Severity: Medium. Reverses a prior ask: YES** for page size 20 (2026-10-14) and stacked dates (2026-12-08).

### M-10: Too much is glyph-only
- **Cited:** UI-TBL-15 and UI-TBL-16 (2026-12-08), UI-TBL-18 (2026-12-07), UI-TBL-32, UI-TBL-55, UI-TBL-56, UI-TBL-64 (2026-12-18).
- **Today:** Type, visibility, owner, pipeline stage and row actions are icons of about 14px, with the word in a hover card. Destructive actions are glyph-only because "Undo covers mistakes".
- **Why it hurts:**
  - **Recall over recognition:** Sixteen content types as icons is a vocabulary to memorise. Hovering 20 rows to decode a column is slower than reading a word.
  - **Sighted keyboard users:** Focusing a glyph does not show its label. You must know to press `i`.
  - **Fitts's law:** The expand button is about 20px wide. Row spacing probably satisfies WCAG 2.5.8's exception, but it is still a slow target.
  - **The safety argument is early:** Policy still lists the library's edit-in-place as unbuilt, and the December audit counted 46 `hx-confirm` uses.
- **Resolution: Refine.** Replacement rule: *"Glyph-only is allowed for at most two columns per table, each with five or fewer values and an in-page legend. Status always has a word. Destructive actions show a word, or live in the ⋯ menu with one. Hit areas are at least 24×24px."*
- **Severity: High. Reverses a prior ask: YES** (2026-12-07, 2026-12-08, 2026-12-18; Q7).

### M-11: Blank cells mean several different things
- **Cited:** UI-TBL-10 (2026-12-18, reversing 2026-12-07).
- **Today:** Empty, not applicable and not analysed all render as nothing, and the shared table emits no hidden text either.
- **Why it hurts:** You were right that a wall of `—` is noise. But "not analysed yet" is work to do, while "none" is an answer. Blank hides failures in exactly the pipeline columns where they matter.
- **Resolution: Refine.** Replacement rule: *"Blank means no value, with screen-reader text 'none'. Not yet run shows a faint `·`. Failed shows a status glyph and word. Zero shows 0."*
- **Severity: Medium. Reverses a prior ask: PARTLY** (2026-12-18).

### M-12: Everything is bordered, so nothing stands out
- **Cited:** P3, UI-GEN-04, UI-GEN-12 (#207, #242), UI-PNL-10, UI-DET-01.
- **Today:** Every panel has a 3:1 border, a tinted band and a bold title. The table inside adds its own border and shadow.
- **Why it hurts:**
  - WCAG 1.4.11 covers controls and meaningful graphics. It does not require 3:1 on container edges.
  - In Charcoal, `--line` is `#86867D` and `--line-strong` is `#7A7A70`. The two tiers look the same, so there is no quiet border.
  - Panel titles are 16px bold in code. The entity title is 16px semibold, so a card can outrank the page. UI-PNL-10 still says 14px.
- **Resolution: Refine.** Replacement rule: *"One boundary cue per level. Panels use the band plus a quiet border. The 3:1 border is for inputs, buttons and the focused region. A table filling a panel has no border of its own. Page title 20px, panel title 14px semibold."* Your "washed out" complaint was real; fix it with fill and type contrast.
- **Severity: Medium. Reverses a prior ask: PARTLY** (2026-12-10).

### M-13: Active tabs look like primary buttons
- **Cited:** UI-GEN-13 (2026-12-20, #313, #317).
- **Today:** The active tab is a solid accent fill, the same accent used for primary actions.
- **Why it hurts:**
  - "You are here" and "do this" now look the same. With tabs, a selected row and a primary button on screen, the accent stops guiding the eye.
  - `tabs.html` places extra controls *inside* the `tablist` element, which should own only tabs.
  - Tabs that navigate to other pages should be links with `aria-current="page"`, not `role="tab"`.
- **Resolution: Refine.** Keep the strong visibility you asked for. Use a `--tab-active` fill joined to its panel, with a 3px accent edge and semibold ink. Move the extra controls outside the tablist.
- **Severity: Medium. Reverses a prior ask: NO.** It meets the same goal with a different token.

### M-14: Filters expose everything, then hide it
- **Cited:** UI-FLT-01, UI-FLT-02, UI-FLT-09 (2026-12-18).
- **Today:** The filter card offers "all reasonable" fields. It is collapsed by default but opens when a filter is active, pushing the table down.
- **Why it hurts:** Hick's law applies when choosing, and the layout moves just when results matter. Collapsed, "Filters (2)" says how many, not which. UI-FLT-02 (remembered open state) also competes with "open when active".
- **Resolution: Refine.** Replacement rule: *"Show the 3–5 most-used filters inline, and put the rest behind 'Add filter'. Active filters are always visible as removable chips. Applying a filter never moves the table."*
- **Severity: Medium. Reverses a prior ask: PARTLY** (2026-12-18). All fields stay reachable.

### M-15: The guidance is too large to follow
- **Cited:** the whole policy, `rules-index.md`, `SKILL.md`.
- **Today:** Those three files total 304 KB, roughly 75,000 tokens at four bytes per token. The index claims 247 rules but has 248, because the UI-PNL-05 row is malformed. UI-JOB-10 is used twice. December's review counted 218, so it grew by about 30 in under three weeks.
- **Why it hurts:**
  - Nobody can hold 248 rules, and an agent that loads them all dilutes the few that matter.
  - Duplication causes drift: UI-PNL-10, UI-FRM-13 and UI-OMN-09 all contradict newer policy, and UI-BRW says no browser rule exists when P1 has one.
- **Resolution: Retire most prose** (section 4).
- **Severity: High. Reverses a prior ask: NO.**

## 3. High-Value Things the Operator Has NOT Asked For Yet

### O-01: Rail toggle and peek
- **Gap:** M-02. This is the cheapest large gain in working space.
- **Pattern:** Reuse the existing `PanelState.open` with id `<splitId>.rail`. Put the toggle in the main column so it survives the collapse.

```html
<button type="button" data-oc-rail-toggle aria-controls="forum-rail"
        th:aria-expanded="${railOpen}">Details <kbd data-keymap-hint="split.rail">\</kbd></button>
```
```css
[data-oc-split][data-rail="closed"] > :is([data-oc-split-handle], [data-frame="details"]) { display: none; }
[data-oc-split][data-rail="closed"] > [data-oc-split-start] { flex: 1 1 100%; }
```
  Use `\` for the rail, pairing with `Ctrl+\` for the menu. When it is closed, selecting a row can open the rail as a temporary drawer that Esc closes.
- **Effort: Small** (drawer: Medium). **Impact: High.**

### O-02: A focus and announcement contract for swaps
- **Gap:** P4 says focus lands "somewhere sensible" after a swap. In code, only paging from a focused row restores it. Sorting replaces the whole table, and the sort links have no id. Sort, page and filter results are not announced (WCAG 4.1.3).
- **Pattern:**
  - Give controls stable ids, such as `th:id="${table.tableId + '-sort-' + col.key}"`. htmx refocuses a matching id after a swap.
  - Put one `role="status"` region in the layout, outside every swap target. Fill it from an `HX-Trigger` event: "42 items, sorted by date, page 2 of 5".
  - Fallback order: same id, same row, nearest row, region heading.
- **Effort: Small. Impact: High.**

### O-03: Protect unsaved work
- **Gap:** Autosave needs a failure story. I found no unsaved-changes guard in the library, and preference saves swallow errors.
- **Pattern:** Mark the field `data-dirty` on input and clear it on a confirmed save. Show "Not saved · Retry" on failure and keep the text. Add `beforeunload` only while something is dirty. On a 401, offer sign-in in a new tab, then retry. Send a version with each `PATCH`; on 409, show both values.
- **Effort: Medium. Impact: High.**

### O-04: One complete set of region states
- **Gap:** The library has empty and error states, but the table error has no Retry. I found no shared message for a failed swap, so a failed sort can leave old rows looking current.
- **Pattern:** Define six states: first load, refreshing (keep rows, dim slightly), empty, no matches (with Clear filters), failed (with Retry), and stale ("Updated 14 min ago · Refresh"). Handle `htmx:responseError` and `htmx:sendError` once, marking the target region.
- **Effort: Medium. Impact: High.**

### O-05: A bulk-action bar that doesn't move the table
- **Gap:** The bar appears *above* the rows on the first tick and pushes them down, so your second click can hit the wrong row. Selection covers only the current page.
- **Pattern:** Overlay the header row or dock at the panel's bottom edge. Offer "20 on this page selected · Select all 1,284 matching", which posts the filter query, not ids. Build `Shift+↑/↓` and Shift-click. Return focus to the table afterwards.
- **Effort: Medium. Impact: High.**

### O-06: A real density toggle
- **Gap:** Policy stores a density preference, but I found nothing in the library that uses it.
- **Pattern:** Put `data-density="compact|comfortable"` on `<html>`, driving `--row-h`, `--cell-py` and `--table-fs`. Tailwind 4 reads them as `h-(--row-h)`. Place the control in Table settings and the profile menu.
- **Effort: Medium,** because the table hard-codes `leading-7`. **Impact: Medium.**

### O-07: Finish the tree table
- **Gap:** The base is good: `treegrid` role, levels, and `←/→` behaviour. Missing are a tab stop on the current row, Home/End, lazy children, remembered open branches and sorting.
- **Pattern:** Use M-04's single tab stop. Load children on first expand and swap them in after the parent row. Add `aria-setsize` and `aria-posinset` when children are partial. Sort siblings within their parent instead of turning sorting off.
- **Effort: Large. Impact: Medium** (High for concept-heavy apps).

### O-08: Named views, Reset layout, and multi-window precedence
- **Gap:** Power users switch between tasks, not between single preferences. Two windows of different widths share one saved layout.
- **Pattern:** A named view is a saved query string plus presentation settings, listed in the palette. Precedence: **URL, then this window (`sessionStorage`), then saved, then default**. Layout changes apply to the current window at once and seed new ones.
- **Effort: Medium. Impact: High.**

### O-09: Shortcut discovery
- **Gap:** `?` lists everything for the page in one flat overlay, and you must already know `?` exists.
- **Pattern:** Add a filter box, and show the focused region's keys first. Put a visible "? Shortcuts" item in the frame. Show each command's key beside it in the palette, if it does not already (I did not check).
- **Effort: Small. Impact: Medium.**

### O-10: Skip links, landmarks and region cycling
- **Gap:** I found no skip link in the library; app layouts may have one. `Shift+J/K` moves between panels, but nothing moves between menu, main and rail.
- **Pattern:** Add "Skip to main" and "Skip to table" links, and label each landmark. Provide a next/previous region command, listed in `?`. `F6` is the desktop convention but belongs to the browser here, so choose another key.
- **Effort: Small. Impact: Medium.**

### O-11: A colour and signal budget
- **Gap:** There are about 15 type colours, 15 record-kind colours, plus freshness, due, status, visibility, origin, accent and frame. Each passes contrast, but no rule limits how many appear together.
- **Pattern:** Per view, allow one accent, up to three status colours, and one categorical colour family. Everything else is neutral ink. Report the count of distinct colour tokens per page in the visual check.
- **Effort: Small. Impact: High.**

### O-12: Vertical rhythm and optical alignment
- **Gap:** Padding steps are defined, but the *relationship* between gaps is not, so sections and siblings can look equally spaced.
- **Pattern:** 4px within a group, 8px between related items, 16px between sections. Panel titles, first-column text and field labels share one left edge. Center icons on text x-height.
- **Effort: Small. Impact: Medium.**

### O-13: Respect system preferences, and test every theme
- **Gap:** Reduced motion and forced colours are handled file by file. Row expansion scrolls smoothly regardless of the motion setting. Themes deliberately ignore the system light/dark setting. The December audit found unreadable dark-mode inputs (1.00:1).
- **Pattern:** Add a "Match system" theme choice and one global reduced-motion rule. Screenshot each core component in each theme, plus forced colours, in CI.
- **Effort: Medium. Impact: High.**

### O-14: Take the current view with you
- **Gap:** I found no shared rule for copying or exporting a table.
- **Pattern:** In the table menu, offer Copy link, Copy rows (tab-separated) and Export CSV. All use the current filter, sort and columns, with full values instead of `12.3k`.
- **Effort: Small. Impact: Medium.**

## 4. Rethinking the Guidance Architecture (Taming the 164 KB Policy)

### Proposed layers

| Layer | Content | Size limit | Loaded by agents |
|---|---|---|---|
| **UI Charter** (not yet written) | Audience, 8–10 principles, and which wins in a conflict | 1 page | Always |
| **Pattern specs** | One per pattern: table, tree, panel and rail, filters, form and autosave, tabs, omnibar, frame, job status, detail page | 1 page each | Only the one in use |
| **Component contract** | Parameters, defaults, live example in `/admin/ui-kit` | Beside the code | When editing it |
| **Checks** | Lint, contrast, keyboard and screenshot tests | None | Never; CI reports failures |
| **Decision archive** | Dated history and reversals | Unlimited | Never by default |

**Suggested precedence for the Charter:** don't lose user work › accessible and keyboard-operable › predictable › recognisable › dense › attractive. This one line would have settled M-01, M-03, M-06 and M-10.

**The Charter must also settle the audience.** UI-GEN-01 says one keyboard-first power user. P1 assumes most users are on Chrome, and there are three roles. I suggest: "expert by default, learnable by a newcomer without training".

### Rules for rules

- A rule lives in **one** place. Generate the index from metadata in the specs, and fail CI on duplicate ids or malformed rows.
- A new rule must name its enforcement: **component default, automated check, or human judgement**. Only the last kind earns prose.
- One complaint on one page is a **fix**. It becomes a rule after it appears on a second page or app.
- Budget: about 60 prose rules. Adding one beyond that means retiring one.

### Delete from prose; let the library or CI own it

| Category | Examples | Owner |
|---|---|---|
| Pager markup, count wording, breakpoints | UI-PGR-04, UI-PGR-05, UI-TBL-44 | `oconeco/table` |
| Page-size limits and clamping | UI-PGR-02, UI-PGR-03 | `PageSizePolicy` |
| Combobox roles, tab roles, glyph labels | UI-FLT-07; ARIA parts of UI-TBL-15, UI-TBL-18, UI-TBL-64 | Fragments plus accessibility tests |
| Key wiring per table or panel | UI-KEY-19, UI-KEY-21, UI-KEY-22 | `keymap.js`; `?` is the reference |
| State storage mechanics | UI-PNL-05, UI-TBL-23 | Component contract |
| Contrast numbers and token values | P3 table, theme parts of UI-COL | Colour tests |
| Banned markup (`title=`, raw tables, literal colours, raw keydown) | UI-GEN-06, UI-KEY-02 | Lint |
| Click feedback, polling and stall timings | UI-TPL-10, UI-JOB timings | Shared scripts |
| Survey of old problems, rollout notes, retired rules | Policy §1, §10–§12; UI-TBL-22 | Archive |

**Order of work:** Write the Charter, then the table and panel specs, because those hold most of the conflicts. Archive the old text only as each spec replaces it. Freeze new rules meanwhile, and put the effort into adoption.

## 5. Ranked Top-10 Decisions for the Operator

Ranked by leverage. Blast radius means what users or apps would notice.

| Rank | ID | Recommendation | Reverses Prior Ask | Impact | Effort | Blast Radius |
|---|---|---|---|---|---|---|
| 1 | M-06, O-03 | Stop `Esc`/`F2` discarding typed text; add unsaved-work protection | N | High | S, then M | Expandable rows with forms, all apps |
| 2 | M-01 | Limit resize and inner scrolling to one primary table per page | **Y** | High | M | Every shared panel; pages get longer |
| 3 | M-02, O-01 | Give the right rail its own toggle and key | N | High | S | Pages with a rail; additive |
| 4 | M-04 | One tab stop per table; fix first `j` and arrow scrolling | Partly | High | M | Every shared table; key tests change |
| 5 | M-15 | Write the Charter, freeze new rules, split policy into specs | N | High | M | Docs and agents only |
| 6 | M-03 | Turn automatic Focus mode off by default | Partly | High | S | Users who never set the preference |
| 7 | M-10, M-11 | Cap glyph-only columns; words for status and delete; mark "not run" | **Y** | High | M | Most index tables; columns widen slightly |
| 8 | O-02, O-04 | Restore focus, announce results, show failed and stale states | N | High | M | Every in-place update; mostly additive |
| 9 | M-07, M-08 | Clamp saved heights, add Reset layout, keep columns on filtered links | **Y** | Medium | M | Saved preferences; needs a small migration |
| 10 | M-12, M-13, O-11 | Quieter panel borders, distinct active-tab token, colour budget | Partly | Medium | M | Every page in every theme |

**Suggestion:** Approve ranks 1, 3 and 6 first. They are small to start and mostly additive, and they remove the sharpest daily friction. I am very confident (80+%) in those three. I am fairly confident (60–79%) in rank 2, because it changes a default you have asked for twice; try it on one corpusminder detail page before rolling it out.

**Pending for you: 10 decisions, none blocking; quickest: rank 6, auto-focus off by default (yes/no).**
