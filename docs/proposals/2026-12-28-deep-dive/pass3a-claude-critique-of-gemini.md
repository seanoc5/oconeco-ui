# Pass 3A: Antagonistic Cross-Critique — Claude Opus on Gemini Pass 1B

**Verdict: Gemini found real bugs, but several of its fixes would fail or cause new damage. Keep most of the bug list. Do not adopt Ranks 1, 4 or 7 as written.**

- **The headline height fix does nothing in CorpusMinder.** Resetting a saved panel height would be silently ignored by the app's database statement.
- **"Zero DB migrations" is false for its own plan.** The new `placement` field needs a new column in CorpusMinder.
- **The shared stylesheet would undo CorpusMinder's compact buttons**, used 72 times across 34 templates.
- **Gemini missed the data-loss bug.** `F2` pressed while typing in an open table row collapses that row (M-06).

I was wrong on several points too; see sections 4 and 5. This is all from reading code: I ran no browser, tests or linters.

## 1. Fact-check

| Gemini's claim | Verdict | What the source shows |
|---|---|---|
| Saved height cannot be cleared (`PanelState.kt:70`) | **CONFIRMED, but the fix is broken** | Today a `0` is clamped up to **48px**. If the library maps `0` to null, CorpusMinder's `COALESCE(EXCLUDED.height_px, …)` keeps the old height. |
| Zero migrations (§1.3) | **PARTIALLY TRUE** | True for `open` and `widthPct`. CorpusMinder stores one column per field, so `placement` needs a column and a query change. |
| 8 CSS classes missing from the library | **CONFIRMED** | No definitions in the library. SAMlytics' source CSS has none either; it uses its own `ui-btn-*` names. |
| `night` gets the wrong origin colours (`display-taxonomy.css:45`) | **PARTIALLY TRUE** | The gap is real: about 2.7:1 and 2.6:1 by my hand calculation. The quoted 2.4 and 2.3 are for `fand-dark`. The only app I found loading this file is fand-app, which already sets its own dark values. Latent, not live. |
| Hover cards do not open on focus (`hover-card.js:322`) | **CONFIRMED** | It breaks `UI-GEN-06`. But `i` is not "undocumented": that same rule names it. |
| `:has()` breakage (`frame.css:87-98`) | **PARTIALLY TRUE** | A wrapped rail does leave a gap. Harm to "non-grid containers" is wrong, because `grid-template-columns` does nothing there. |
| Heuresis tabs break `UI-GEN-13` | **CONFIRMED** | Inactive tabs use muted ink, and the active tab has no fill. |
| 14 scripts lack load-once guards | **PARTIALLY TRUE** | 13 have none; `text-annotate.js` guards its document listeners. Eight of the 13 add global listeners and can double-fire. fand-app's layout loads `keymap.js` in the head, outside the swapped `<main>`, so the cited failure should not occur there. |
| `querySelectorAll('*')` layout thrash (`table-expand.js:557`) | **PARTIALLY TRUE** | It is debounced, inline-mode only, and stops at the first cut-off cell. The bigger cost, which Gemini missed, is alternating reads and writes on every row. |
| `text-ent-*` renders with no colour | **PARTIALLY TRUE** | The library omits the tokens, but CorpusMinder and fand-app both define them. |
| Perl linter breaks on multi-line attributes and comments | **WRONG** | It strips comments first, and its tag pattern spans lines and quoted values. |
| Mini-table loses its scroll position | **WRONG** | The panel body is the scroller, and it is already preserved. |
| `isConnected` check is a "zero-cost safety net" | **WRONG** | The loop queries the live document, so it never sees a detached table. |

## 2. UX regressions hiding in the designs

**Collapsed 36px stub**
- **Good when** the rail carries live signal, such as needs-you counts or job status, on a wide screen.
- **Bad when** the page is for reading, the rail is static, or the window is 1024–1279px. With the 64px icon rail, about 100px becomes permanent chrome, plus rotated text.
- **Use instead:** one toggle that never moves, carrying the count. Keep the existing 8px split handle at the edge as a second way back.

**Rail shortcut**
- Gemini lists about six keys. That is a menu, not a decision.
- **`Ctrl+Alt+\`** is the worst option. Windows treats Ctrl+Alt as AltGr, which types ordinary characters on many European layouts.
- **`Shift+\`** types `|`. Registered as `Backslash`, it slips past the typing guard in `keymap.js:177-190` and fires inside text fields.
- **`g r`** risks colliding with app navigation sequences.
- **My own bare `\` was also wrong.** It needs AltGr on German, Spanish and Nordic layouts, and adds another single-key shortcut under WCAG 2.1.4.
- **Pick `Alt+Backslash`** with `typingGuard: true`, remappable. `UI-KEY-04` only bars Alt with letters or digits.

**6px drag bar**
- The idea is right; the rollout is wrong. Adding it to every `[data-fill]` table gives each one a new tab stop and a line under its pager.
- 6px misses the 24px target size. Arrow keys do not satisfy WCAG 2.5.7, which needs a single-pointer alternative.
- The spec omits `aria-valuenow`. It also makes `Home` mean reset, while `split.js` uses `Home` for minimum.
- **Use instead:** one handle per page, on the primary table, with a thin line inside a 24px hit area and a "Reset layout" menu item.

**Focus restoration on a 2–5s server**
- **The feared backwards yank mostly does not happen.** `htmx:beforeSwap` fires when the response arrives, so a user who has moved on is not recorded.
- **The real loss is typed text.** Characters typed during the wait are replaced by the server's older value, and restoring the caret does not bring them back. Move the search box outside the swapped area.
- **It fights Gemini's other fix.** Once cards open on focus, restoring focus to a sort link pops its help card after every sort.
- htmx already restores focus for elements with a stable `id`. The gap is missing ids, not a missing 40-line hook.

**`split :: columns` and the state matrix**
- **Over-coupled.** Gemini itself gives master/detail a separate attribute, a different breakpoint and the opposite Focus-mode behaviour. Those are two components.
- The matrix has no row for `placement`, 1024–1279px, stacked mobile, or a page with both a rail and a master/detail.
- The 256px floor breaks the shipped default: at 784px wide, a 70% split leaves the rail about 211px.
- My Pass 2 A1 `split :: row(…)` also passes whole columns as arguments. I withdraw that signature.

## 3. Over-engineering and scope creep

**`PanelModel` (Rank 7)**
- CorpusMinder calls the shared panel 131 times in 43 templates. Bodies are typically template fragments, which a Kotlin object cannot naturally hold.
- It would push controller changes onto template-only panels, which hurts adoption.
- **Use instead:** `panel(id, title, body, opts)`, where `opts` is an inline map or an optional Kotlin class. Lint the keys, because typos would be silent.
- This reverses my Pass 2 endorsement and conflicts with `UI-TPL-14`, so it needs your ruling.

**One linter (Rank 3)**
- One entry point is fine. Rewriting the working Perl ratchet is not justified by the reason given, and it risks shifting every app's baseline.
- parse5 does not evaluate `th:classappend` or parse JavaScript, so "zero regex false positives" is an overclaim.
- **Start with five rules:** `title=`, `th:if` with `th:replace`, unnamed icon buttons, native confirm, and literal colours.

**`components.css` (Rank 4)**

| App | What it has today | Effect of one shared file |
|---|---|---|
| CorpusMinder (Tailwind 4) | Own `.btn-*`, deliberately unlayered | Loaded after `app.css`, it overrides `.btn-sm`, which relies on coming last |
| CivicStrata (Tailwind 4) | Bootstrap 5, unlayered | Collides on `.btn-primary` and `.badge` |
| fand-app (Tailwind 3) | daisyUI 4 | Collides on `.badge` |
| SAMlytics (Tailwind 4) | None of the 8 classes in source | Helps: this is the real gap |

**Use instead:** an opt-in file, SAMlytics first, plus a CI check that each app defines the classes the library emits.

## 4. Genuine disagreements between 1A and 1B

| Topic | 1A | 1B | My position now |
|---|---|---|---|
| Panel title | 14px semibold | 16px bold | **Revise to 1B.** `UI-GEN-12` and the code agree. Keep my 20px page title. |
| Active tab | Fill plus 3px edge | Solid accent | **Revise to 1B.** You decided this on 2026-12-20, so fix Heuresis to match. |
| Table text | 13 or 14px by density | 12.5px | **Defend 1A**, as a change to `UI-TBL-07`. |
| Resize | Separator on data panels | Bar on every `[data-fill]` | **Narrow both** to one per page. |
| Collapsed rail | Toggle button | 36px stub | **Defend 1A.** |
| Rail key | `\` | Six candidates | **Revise both** to `Alt+Backslash`. |
| Saved height | Share of the window | Pixels, clamped on render | **Revise to 1B.** Simpler, and no migration. |
| Per-window `sessionStorage` | Yes (O-08) | Not proposed | **Defer.** Clamping covers heights. |
| Cards on focus | Fewer stops, `i` for detail | Open on focus | **Sequence it.** Cut the roughly 160 tab stops (M-04) first, then open on focus after the 400ms delay. |
| Table keyboard model | One tab stop per table | Add a roving row stop | **Defend 1A.** 1B adds a stop without removing any. |
| Focus after swaps | Stable ids (O-02) | Global hook | **Defend 1A.** |
| Destructive actions | Undo first | Confirm dialog | **Both:** undo where reversible, dialog where not. |

**Missing from 1B entirely:** auto-focus off by default (M-03), `Esc`/`F2` data loss (M-06), and URL parameters dropping display preferences (M-08).

## 5. Concessions: Gemini wins these

- **Panel sizing:** refit when a tab opens, Focus mode changes or the header is pinned. Clean up on `pointercancel`. Clamp the height without overwriting the saved value.
- **Nested drag (issue #324):** Gemini found the right root cause. My trace adds that shrinking the inner panel saves a wrong outer height, while growing it only freezes the outer one.
- **One saved record for rail open and width.** Cleaner than my separate `<splitId>.rail` id.
- **Load-once guards**, starting with the eight scripts that add global listeners.
- **Accessibility:** links inside `role="tooltip"`, the unnamed Close button on the `?` overlay, and hardcoded splitter limits.
- **Mini-table search** destroying its own input on every swap.
- **Missing component classes and stale `palettes.json`**, which I overlooked.
- **`Ctrl+Enter` promised by `UI-KEY-16` but never built**, and the duplicate `UI-JOB-10` id.

## 6. What the synthesis should carry forward

- **A1. Fix first:** M-06 data loss, issue #324, `pointercancel`, the refit triggers and the eight guards. All small.
- **A2. Height reset:** add an explicit reset field to the library, and change each app's save path in the same release.
- **A3. Rail collapse:** add it to the existing split row using `open` and `widthPct`. Leave issue #273 as a separate component.
- **A4. Components:** opt-in stylesheet for SAMlytics, plus the CI class check.

## Details

- **CorpusMinder save path:** `UserPanelStateRepository.kt:31-41`, `PanelStateService.kt:66-67`
- **CorpusMinder buttons:** `tailwind-input.css:863-927`; stylesheet order in `layouts/main.html:234-243`
- **CivicStrata and Bootstrap:** `src/main/tailwind/tailwind.css:7-14`
- **fand-app:** `tailwind.config.js:26-30`, `layout.html:16-22`
- **Perl linter:** `scripts/ui-lint-metrics.sh:193-199, 264`
- **Not verified:** how each app looks in a browser, and how SAMlytics and CivicStrata save panel state. The CorpusMinder forums were unreachable (HTTP 403).
- **Independence:** a search showed me a few lines of Gemini's Pass 3B on tab colour. I did not open that file.

**Pending your approval:** replace Gemini's Ranks 1, 4 and 7 with the smaller versions in sections 3 and 6, including amending `UI-TPL-14` so panels do not require a Kotlin model (yes/no). I recommend yes, very confident (80+%). Blast radius: the synthesis document and one policy rule; no app code changes yet.
