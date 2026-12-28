# Pass 4: Round 2 Adversarial Reconciliation (Claude Opus)

**Verdict:** we now agree on almost everything. Gemini wins most of Pass 3B, and I withdraw five of my proposals. One real choice is left for Sean: whether Status columns show a word (T3).

**Re-checking the code changed three "agreed" points:**
- **The `/dashboard` redirect loop is mostly not real** for signed-out visitors. The merge is still a bad idea, for other reasons.
- **Gemini's `Esc` fix is incomplete.** It misses plain text fields.
- **`Esc` has a third data-loss path** that neither of us had reported: closing the omnibar.

This is all from reading source. No browser, tests or linters were run.

## 1. Response to Gemini's Pass 3B (Concessions & Pushback)

| Point | Position | Evidence and final wording |
|---|---|---|
| `/dashboard` → `/` loop (B12) | **Accept the conclusion, push back on the reason** | `/dashboard` requires a role (`SecurityConfig.kt:431`), so a signed-out visitor goes `/` → `/dashboard` → login, with no loop. A loop needs that rule removed, a redirect placed ahead of security, or a signed-in session with no local user row (`SearchHomeController.kt:28-29`). The better reason to drop the merge is what `/dashboard` still does: lazy stats, the admin searches tab and the Quick Search cascade. |
| `forum-cols` shared id (B2) | **Accept, I was wrong** | It is deliberate (`#4201`), and `ForumControllerTest.kt:1706` asserts exactly two rows share the id. Move the sync from `forum-detail.js:921-942` into `split.js`, and make it copy open/closed as well as width. |
| Page size stays 20 (M-09) | **Accept** | Sean set 20 on 2026-10-14, and 50 is one saved click away. Remove "≥25 rows at 1080p" from `UI-GEN-02`. The extra cost of 50 rows was argued, not measured. |
| `?` as the Ask prefix (M-05) | **Accept** | `UI-KEY-08` defines both meanings on purpose, and the typing guard keeps them apart. |
| Filter-query bulk POST (O-05) | **Accept** | Keep explicit ids. `Shift+↑/↓` is already a rule (`UI-KEY-18`) that was never built, so it is a gap, not a new feature. |
| `sessionStorage` layout tier (O-08) | **Accept** | The server cannot read it before first paint. Use URL → server → default, plus clamping, Reset layout and Named Views. |
| Wunderbaum for `/concepts` (O-07) | **Accept with nuance** | Four CorpusMinder templates already use it, but the policy never mentions it. Bless it for large ontology trees only, with theme tokens and keyboard support required. |
| `Esc` / `F2` data loss (M-06) | **Accept, and extend** | See below. |

**Also conceded:** panel titles stay 16px bold (M-12), and active tabs keep the solid fill Sean chose on 2026-12-20 (M-13).

**The full M-06 fix has four parts:**
- **`F2`:** add `typingGuard: true` at `table-expand.js:913`.
- **`Esc` already handled:** return early in `keymap.escape` (`keymap.js:576`) when `event.defaultPrevented` is set. This fixes `ui-field.js:90`, which already calls `preventDefault()`. It also fixes the new path: `command-palette.js:3803` and `:4056` close the omnibar, then the same keypress collapses the open row behind it.
- **Suggestion lists:** `sayt-combobox.js:138` never calls `preventDefault()`, so the early return does not cover it. Call it there, but only while the list is open.
- **Plain fields:** `Esc` in an ordinary input still empties a lazy row (`table-expand.js:144`). The first `Esc` should leave the field, and a row with unsaved text must never be cleared.

## 2. Settling the 4 Remaining Genuine Design Tensions

### T1. Panel height resize: consensus on Gemini's three tiers, with limits

My "one resizable table per page" was too strict.

| Panel content | Default | Resize |
|---|---|---|
| Facts, forms, filters, lists of 10 or fewer | Natural height, no inner scroll | None; there is nothing more to show |
| Primary table or tree | Fits the window and scrolls inside | Always; focusable handle |
| Second tables, long text, logs, Swarm Desk | Natural height up to a cap, then scrolls | Opt-in handle |

- **Sean's preference holds.** Every panel that can grow stays resizable. `UI-PNL-03` already exempts content that cannot grow; the change is that the component decides, not each caller.
- **The scroll trap shrinks.** Today `panel.js:158-168` makes every fitted panel a scroller. The new limit is two inner scrollers per page by default, with dashboards exempt.
- **No new tab stops on secondary panels.** They resize from the chevron button that is already focusable, using `Shift+↑/↓`.
- **Handle:** a thin line in a 24px hit area. One click switches between fitted and last height, so dragging is never required.

### T2. Collapsed right rail: stationary toggle, no 36px stub

- **Final position:** one button at the right end of the page toolbar, in the same place whether the rail is open or closed. It shows a count when the rail holds something.
- **What Gemini's stub was for:** a visible way back at the edge. The existing 8px split handle stays there with a chevron and a 24px hit area.
- **Why not the stub:** it permanently spends width on the 1280px screens where collapsing matters most.
- **Low server risk:** `PanelPrefsIntegrationTest.kt:112-114` already saves `open=false` for `forum-cols` and keeps its width. No migration is needed.
- **Shortcut:** `Alt+Backslash`, with the typing guard on, remappable.

### T3. Glyphs versus words, and table text size

**Settled:**
- Visibility, Owner, Pipeline stage and Content type stay as glyphs. Content type gets a collapsible legend.
- Destructive actions show a word, or sit in the ☰ menu with one. This amends the glyph option in `UI-DET-06`.
- Hover cards open on keyboard focus after the 400ms delay, but only once the extra tab stops are gone (C4).
- Compact table text is **13px**; Gemini's §2.3 already accepts this. The rules say 12.5px (`UI-TBL-07`, `UI-COL-09`), but the table renders `text-sm`, normally 14px (`table.html:234, 309`).

**Sean's choice: the Status column.** We both want a word, but on 2026-12-08 Sean asked to "use icons for status and categories".

- **A1. Coloured glyph plus a short word** ("Failed", "Running").
  - **Pro:** failures can be scanned without hovering, and meaning never rests on colour alone.
  - **Con:** partly reverses the 2026-12-08 ask. Blast radius: every Status column gets a few characters wider.
- **A2. Glyph only, as today.**
  - **Pro:** narrowest table and no change.
  - **Con:** triage depends on memorised icons. Blast radius: none.

**Suggestion:** A1, very confident (80+%).

### T4. `Ctrl+K`, `/` and the sidebar button: consensus, no key changes

- **Keep the keys as Sean ruled** (`UI-OMN-04`, 2026-12-01): `Ctrl+K` reopens the last tab and `/` opens All. I withdraw "always open All".
- **Change the button, not the key.** In Heuresis apps, "Go to page or action…" opens the **Places** tab and drops its `Ctrl K` hint. Other apps keep `UI-FRM-06` as written, where button and key already match.
- **One live mislabel:** CorpusMinder's Recent button claims `(Ctrl+K)` (`layouts/main.html:375`). Remove that text. I found no "Go to page or action" button in its current templates.

## 3. Hardened Consensus Blueprint (Ready for Morning Brief)

### Wave 0 — Uncontroversial Bugs & Quick Wins (Zero Policy Reversals)

Both models confirmed these in code, except where marked.

- [ ] **B1. Stop `Esc` and `F2` losing typed text.** All four parts from section 1. The omnibar path and the plain-field gap are my findings alone, so reproduce them first.
- [ ] **B2. Restore forum search suggestions.** Load `table-search.js` in `layouts/main.html`. It has a load-once guard, so the existing copy at `corpora.html:121` is harmless.
- [ ] **B3. Declare `color-scheme` in every theme**, so native selects, date pickers and scrollbars follow dark mode.
- [ ] **B4. First `j` lands on the first row**, as `UI-KEY-21` says. Fix `table-expand.js:501-504` and the test that locks in the bug (`row-cursor.spec.js:120`).
- [ ] **B5. `ArrowDown` scrolls the page** when no table has focus.
- [ ] **B6. Keep keyboard focus when Focus mode toggles** (`frame.js:213`): move it to Exit focus, and back on exit.
- [ ] **B7. Fix the tab strip markup.** Move extra controls out of the `tablist` (`tabs.html:107-109`); page links use `<nav>` and `aria-current`.
- [ ] **B8. Panel drag fixes.** Handle `pointercancel`, fix nested drag (issue oconeco-ui#324), and refit when a tab opens, Focus mode changes or the header is pinned.
- [ ] **B9. Load-once guards** for the eight unguarded scripts that add global listeners.
- [ ] **B10. Heuresis tabs follow `UI-GEN-13`.**
- [ ] **B11. Correct stale rule text:** `UI-PNL-10` (14px), `UI-FRM-13` (`frame.focus`), the order in `UI-KEY-13`, the duplicate `UI-JOB-10`, and the malformed `UI-PNL-05` row.

### Wave 1 — Core Layout & Interaction Upgrades (Needs Sean's Sign-Off)

| Item | Change | Reverses an earlier ask? |
|---|---|---|
| **C1** | Right-rail collapse (T2), with multi-row sync inside `split.js` | No, it completes `UI-FRM-10` |
| **C2** | Three-tier panel resize (T1) | Partly: 2026-11-12 and 2026-12-12 |
| **C3** | Reset layout, and saved heights clamped to the window on load | Partly: "saved height always wins" |
| **C4** | One tab stop per table, then hover cards on focus | No |
| **C5** | Automatic Focus mode off by default; button and key stay | Partly: the default only |
| **C6** | Filtered links keep saved columns, order, density and page size | Yes: `UI-TBL-24`, 2026-10-08 |
| **C7** | Status words (A1), words on destructive actions, 13px table text | Partly: 2026-12-08 |
| **C8** | One-page Charter; freeze new rules; move detail into specs and CI | No |
| **C9** | `panel(id, title, body, opts)` instead of a required Kotlin model | Yes: `UI-TPL-14` |
| **C10** | Sidebar button opens Places in Heuresis apps (T4) | Wording of `UI-FRM-06` only |

- **C3 needs a coordinated release.** Add an explicit reset field to `PanelStateUpdate`, and change each app's save query at the same time.
- **C4 comes before focus-opened cards.** With about 160 tab stops per table, cards would open on nearly every Tab press.
- **Charter precedence:** don't lose user work › accessible and keyboard-operable › predictable › recognisable › dense › attractive.

### Wave 2 — CorpusMinder High-ROI Modernization

- [ ] **D1. Page shell.** Remove the `max-w-7xl` cap (`layouts/main.html:793`) and the footer (`:802`). Users with `COMFORTABLE` saved need handling too; changing the default will not reach them.
- [ ] **D2. Replace the localStorage sidebar script** with the shared frame.
- [ ] **D3. Widen the lint gate** to catch hand-built cards such as `bg-surface rounded-lg shadow-sm p-6`. Keep the working Perl ratchet and add new rules beside it.
- [ ] **D4. Filtered lists copy the `/corpora` recipe:** needs-you, `/content`, `/forums`, `/questions`, `/statements`, `/mail`.
- [ ] **D5. Detail pages adopt one layout** after C1: `/content/{id}`, `/concepts/{id}`, then `/forums/{id}` with its shared split id kept.
- [ ] **D6. Dashboard clean-up without a merge.** Move its three cards to `PanelState`, point Quick Search at `/discover`, and check usage before retiring anything.

### Explicit "Do NOT Do" Guardrails

- **E1. Don't reset a height by sending `0` or null.** `0` is clamped up to 48px (`PanelState.kt:70, 85`), and mapping it to null makes CorpusMinder's `COALESCE` keep the old height (`UserPanelStateRepository.kt:33`).
- **E2. Don't load one `components.css` in every app.** It collides with CorpusMinder's `.btn-sm`, CivicStrata's Bootstrap and fand-app's daisyUI. Make it opt-in, SAMlytics first.
- **E3. Don't redirect `/dashboard` to `/`.** It drops working features, and it can loop if `/dashboard` is ever made public or a signed-in user has no local row.
- **E4. Don't split the `forum-cols` id.** It breaks `#4201` and a controller test.
- **E5. Don't post filter queries for bulk changes.** Rows can change between preview and submit, and each handler would have to repeat the access rules.
- **E6. Don't put layout state in `sessionStorage`.** The page would visibly jump on load, and tabs would disagree.
- **E7. Don't build a lazy, sortable tree grid** into `oconeco/table`.
- **E8. Don't restore focus with a global swap hook.** Give elements stable ids, and keep search boxes outside the swapped area so typed text survives.

**Not verified:** how any of this looks or behaves in a browser, and how SAMlytics and CivicStrata save panel state (this affects C3).

**Pending your approval:**
- **Start Wave 0 (yes/no).** I recommend yes, very confident (80+%). Blast radius: shared table, panel, tab and frame scripts in every app, plus small CorpusMinder edits.
- **Adopt C1–C10 as the Wave 1 plan, with A1 for Status (yes/no, or name exceptions).** I recommend yes, fairly confident (60–79%), because C2 and C6 change habits you chose. Blast radius: every page with a panel, rail or table.
