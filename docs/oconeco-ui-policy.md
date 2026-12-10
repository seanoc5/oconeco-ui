# OconEco UI Policy — v0.2 (decided)

> **Status: decided 2026-10-07; being implemented.** Phase 1 (the shared table kit `TableModel` + `ui/table`, keymap, hover card and `/admin/ui-kit`) has shipped, phase 2 has moved every list page onto the kit (epic #1091 stays open for the remaining kit features #1282–#1284 and #1329), and phase 3 (edit in place, epic #1324) is filed; per-page status lives in `docs/design/ui-table-inventory.md`. Drafted 2026-10-07 by the corpusminder coordinator from a survey of five repos. Decisions are recorded in the log at the end as they are made; a rendered reading copy of this draft lives at https://claude.ai/artifact/FdqE3Yr6RaJ8RTHMxDaQ8d (private). This file in git is the source of truth. It moved from corpusminder-spring (`docs/design/oconeco-ui-policy.md`, at e2ac8f39) to this oconeco-ui repo on 2026-10-15; earlier history is there. Per-page status files mentioned here (`ui-table-inventory.md`) stay in corpusminder-spring.

Desktop-first, dense, keyboard-first UI for corpusminder, fand-app and the other Spring Boot + Thymeleaf + HTMX apps · drafted 2026-10-07 from a survey of 5 repos · status: decisions recorded 2026-10-07; the skill and the shared library are built and being adopted (guidance review: oconeco-ui#198)

**You already have most of the parts, but each is used in only one or two places.** corpusminder has a reusable table kit used by 2 of ~45 list pages, autosave on 2 pages, a Ctrl‑K palette, and server-side user settings. fand-app has a `/` omnibar and its own palette. The apps share no code, and they split into two CSS families: Tailwind (corpusminder, fand-app) and Bootstrap (SAMlytics, civicstrata, spring-search-tempo).

**The proposal:** turn your preferences into rules a worker can check, choose one implementation per concern (one table component driven from Kotlin, one keymap, one autosave + undo mechanism, one omnibar), build it in corpusminder first, then extract it for fand-app.

**Decisions:** all 12 answered 2026-10-07; see section 11 and the log in section 12.

## 1 · Survey: what exists today

| Concern            | corpusminder (270 templates)                                                                                                                                    | fand-app (169)                                                 | SAMlytics · civicstrata · search-tempo                                                                                                                                               |
|--------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| CSS                | Tailwind 3.4, built locally; app colour tokens; no dark mode                                                                                                    | Tailwind + daisyUI, custom `fand` theme                        | Bootstrap 5 (CDN, webpack, WebJars respectively)                                                                                                                                     |
| HTMX               | 2.0.11, vendored (hand-patched, issue #1065); no `hx-boost`  | 2.0.11, vendored (issue #1810) + htmx-spring-boot  | 2.0.11 vendored (SAMlytics) · 2.0.10 npm bundle (civicstrata) · 2.0.7 webjar (search-tempo)  |
| List pages         | ~45. 2 use the shared table kit, ~30 hand-written tables, ~8 card grids. Two sort conventions (`sort/dir` ×18, `sortBy/sortDir` ×7) and two paging models       | Rules in CLAUDE.md; reference pages `catalog/`, `countries/`   | Uneven; sortable headers on ~13–14 pages each                                                                                                                                        |
| First column / ids | Usually the name, linked; ids rarely shown (corpora only); no id/created/updated tooltips                                                                       | Linked values; a few raw ids                                   | civicstrata shows ids often                                                                                                                                                          |
| Editing            | 26 separate form pages (23 share create/edit); 5 HTMX inline row edits; autosave on 2 pages; **no undo**                                                        | Form pages; todos edit inline                                  | Form pages; search-tempo has some inline edits                                                                                                                                       |
| Keyboard           | Ctrl‑K palette (screens; record search behind an off flag); ~6 separate key handlers; `/` focuses the header search (in `sayt-combobox.js`); no shortcut help | `/` omnibar + Ctrl‑K palette (database-driven)               | search-tempo: `/`, j/k on one page                                                                                                                                                 |
| Search engines     | 7 separate search pages; engine choice differs per page; per-user engine defaults stored in `UserSettings`                                                      | Omnibar search-as-you-type                                     | —                                                                                                                                                                                    |
| Profile menu       | Top right: Profile, Help, Settings, Logout. **No About.**                                                                                                       | Bottom of the sidebar: View as, Theme, Help, Profile, Sign out | Dropdowns with 2–3 items; none show the version                                                                                                                                      |
| Prior guidance     | CLAUDE.md Thymeleaf rules, `docs/ui-forms.md`                                                                                                                   | CLAUDE.md "UI conventions"                                     | search-tempo has a "portable style pack" made for this purpose, which nobody uses; your `index-list-pages` skill says "write Bootstrap markup", which is wrong for the Tailwind apps |

> HTMX versions re-read from each app's templates and vendored files on 2026-11-06. The 2026-10-07 survey said 1.9.10 for corpusminder, fand-app and SAMlytics; all five apps are on htmx 2.x. htmx 2 keeps its history snapshot in sessionStorage (htmx 1.9 used localStorage).

**Live bug found during the survey:** corpusminder's `sayt-combobox.js` registers `Ctrl`+`1`–`4` and `Alt`+`F`/`C`/`T` on *every page*, and blocks them even on pages without the target field. Which keys collide depends on the browser *and* the OS: Ctrl+1–8 switch tabs in Chrome (Linux and Windows) and Firefox on Windows, but do nothing in Firefox on Linux, which uses Alt+1–8. In Firefox, Alt+F and Alt+T open the File and Tools menus. This is exactly the kind of collision a single keymap registry prevents. (Corrected 2026-10-07; the script also gives corpusminder its `/` and `?` search focus.)

### Other smells, worst first

1.  The table kit exists but is ignored, so every list page behaves a little differently.
2.  User preferences live in two places: server-side `UserSettings`, which has a `preferDenseCrudTables` flag no template reads, and localStorage for density and columns.
3.  Every page shows its title twice (header title plus a big `text-2xl` h1, on 85 pages), which spends vertical space.
4.  Primary buttons are mixed indigo and amber, and button classes are written out inline every time (168 indigo buttons). Padding ranges from `p-2` to `p-6`.
5.  About 40 inline `<script>` blocks and 17 inline `<style>` blocks. Libraries come from CDNs at runtime (`marked` is loaded twice). There's an Alpine `x-data` attribute, but Alpine is never loaded.

## 2 · Principles: your preferences, sharpened into checkable rules

### P1 · Desktop is the workspace

Design for 1440–1920px wide; the minimum supported width is 1280px (below that only the mobile-safe baseline below applies). Pages use the width: a three-region workspace (nav · main · optional right detail panel) instead of a centred 800px column.

Mobile is a *separate, small* set of views (status, nudges, approvals, read-only detail). Other pages only need to not break on a phone.

Check: no `max-w-3xl`/`container` centring on data pages; a list page shows ≥ 25 rows at 1080p.

#### Mobile-safe baseline (decided 2026-11-28, oconeco-ui#74)

"Doesn't break on a phone" means these eight rules, each checkable at 390×844 (phone) and 768×1024 (tablet). Recipes, the drawer pattern for Tailwind and Bootstrap, and the shared Playwright check are in [`mobile-baseline.md`](mobile-baseline.md).

1. **Viewport meta** on every layout: `width=device-width, initial-scale=1`. No `maximum-scale` or `user-scalable=no` (they block zoom and fail WCAG 1.4.4).
2. **No page-level horizontal scroll at 390px.** Wide content scrolls inside its own container (`overflow-x-auto` wrapper on tables, code, charts, maps).
3. **Nav:** below the `lg` breakpoint (1024px) the left sidebar is an off-canvas drawer: a menu button in the header, a backdrop, closes on Esc, on backdrop tap, and after navigating. Ctrl-K must still open the palette full-width.
4. **Tables:** keep the dense desktop table; on narrow screens wrap it in a horizontal scroller with a sticky first (name) column. No card views for every list in Phase A.
5. **Touch:** primary actions and nav links get a ≥ 44×44px hit area on `pointer: coarse` (padding only, so desktop density is unchanged). No action is reachable *only* by hover (row-hover buttons, tippy-only info): give it a tap equivalent or a row menu.
6. **Forms:** inputs ≥ 16px font on mobile (stops iOS auto-zoom); multi-column forms collapse to one column below `md`.
7. **Modals and dialogs** fit within `100dvh` and scroll internally.
8. **Right detail panel** (three-region layout) stacks below the main content, or opens as a sheet, below `lg`.

Check: the `tests/mobile` Playwright check (rules 1, 2, 3, 5, 6 automated, with screenshots as a CI artifact); rules 4, 7 and 8 are on the manual checklist in `mobile-baseline.md`. Each app runs it on its ten busiest pages.

### P2 · Density by default

Font sizes come from the type scale in section 3 (body 14, tables 12.5), not from this rule. Table rows are 28px (compact) or 34px (comfortable), compact by default. Padding steps are 4/6/8/12/16px only (6px is the table-cell step, `py-1.5`; decided 2026-12-09, guidance review C6). No hero headers on working pages, and the title appears once.

Check: no `p-6`/`py-4` inside data regions; the page title isn't repeated as an h1.

### P3 · Hierarchy beats prettiness

You should be able to tell regions, labels, values and controls apart at a glance, without hunting.

- **Regions** have visible 1px borders (contrast ≥ 3:1 against the background) and a tinted header band.
- **Region borders use the region token (`--line`, ≥ 3:1 on `--page` and `--surface`, so a bare `border` is already right); never lighten borders, labels or fills below the token values to look cleaner.** The only quiet line is the row divider inside a table: `divide-hairline` / `border-hairline` (`--hairline`, ≥ 1.5:1). The header band (`--band`) steps ≥ 1.15:1 from the page and the panel. Checked for every theme by `tests/colour/theme-borders.test.mjs` (oconeco-ui#207).
- **Labels** are small, uppercase or semibold, and muted.
- **Values** are regular weight in full-contrast ink.
- **Controls** look like controls: inputs have a border and a fill, buttons are filled or outlined (never bare text), links are coloured.

Check: WCAG AA contrast for all text (AAA for body text where possible); no borderless inputs; one accent colour for actions; status colours (ok/warn/bad) never used for decoration.

### P4 · The mouse is optional

Every action can be reached from the keyboard, and the frequent ones have a single key. Focus is always visible. After an HTMX swap, focus lands somewhere sensible.

Check: Tab order follows reading order; every list page passes "find a row, open it, edit a field, undo" without touching the mouse.

### P5 · Edit where you read

Detail pages and table rows are editable in place and save automatically. Edit pages still exist (Create uses the same template) for careful or bulk edits.

Check: every field shown on a detail page that the user may change is editable in place.

### P6 · Undo instead of confirm

Reversible actions (field edits, soft deletes, bulk tag changes) run immediately and offer Undo. Confirmation dialogs are only for irreversible or outward-facing actions (hard purge, sending email, publishing).

Check: no `hx-confirm` on a reversible action.

### P7 · State lives in the URL; preferences are only defaults

Sort, filter, page and search engines are all in the query string, so Back, refresh and shared links work. Saved user preferences apply **only on a fresh load**: a request carrying *any* table parameter is an existing page and uses only its own parameters plus the app defaults; a request with none (a menu link, a bare bookmark, a new tab) uses the saved preferences. Never fill individual gaps from saved preferences, or one tab's save would leak into another tab's next click.

Check: reloading a filtered, sorted table shows the same rows.

## 3 · Visual rules

### Tokens (CSS variables, every app; Tailwind 4)

- **Brand colours and font stacks have one source: `brand/brand.css`** (decided 2026-11-08). The four logo colours are `--brand-green`, `--brand-blue`, `--brand-teal`, `--brand-gold`; never type a logo hex in an app. Drifted values and their replacements are listed in `app-palettes.md`.

- Colours are defined once as CSS variables (`--surface`, `--ink`, `--line`, `--accent`, `--ok/warn/bad`) and mapped to utilities with Tailwind 4's `@theme inline` in the app's entry CSS (no `tailwind.config.js`; see [`tailwind-4.md`](tailwind-4.md)). **Dark mode and named themes are coming (Q10)**, so this is binding from day one: a theme is a `[data-theme="…"]` block that redefines the variables, set on `<html>` from the user's server-side setting (falling back to the app's default theme; the shared lib does not read `prefers-color-scheme`, see `oconeco-ui-lib.md` "Themes"). Templates and components never use literal colour classes (`bg-white`, `text-gray-700`, `bg-amber-500`); only token-backed ones (`bg-surface`, `text-ink`, `bg-accent`). The CI lint flags literal colour classes. daisyUI (already in fand-app) works the same way and ships ready-made themes; evaluate it for corpusminder in phase 1 rather than hand-rolling a second theme system.
- One accent colour per **theme**, defined as that theme's `--accent` (decided 2026-10-15, replacing the earlier fixed per-app accent: corpusminder amber, fand-app logo blue). Each app's default theme, and so its default accent, is listed in `app-palettes.md`. Buttons, links, focus rings and the selected row all use the accent; never hard-code it.
- **When one colour means several things (decided 2026-11-08, F3; easy to change: the order and thresholds live in `tests/colour/palettes.json`):** precedence, highest first, is **app frame identity › action accent (buttons/links) › status (`--ok/--warn/--bad`) › category (`--ent-*`, section colours)**. A lower meaning must stay distinguishable wherever a higher one is present. Examples: a green `--ok` badge on fand-app's green-tinted page must not be the frame green, so fand-app's `--ok` is a teal-leaning green and every status also carries a word or glyph; corpusminder's Insight gold must not be mistaken for `--warn`, so `--warn` is orange; a category colour never fills a status badge. Check: `node --test "tests/colour/*.test.mjs"` (status 3:1 on the page tint, and distance from frame/accent/category colours; exceptions are recorded in the data file with a reason).
- **Gold and amber** (decided 2026-10-31): gold reads as gold only at mid tone; darkened enough for white text it turns brown or olive. So a gold menu is mid-tone with dark text, and on a dark or light frame gold is the *highlight* (active item, buttons, indicators). Gold or amber is never text on a light page, only a fill with dark text on it. Every text/fill pair in every theme reaches 4.5:1, checked by a lib test that parses `themes.css`. **Themes live in one place: `oconeco-ui-lib`** (`static/oconeco/css/themes.css` plus the `OconEcoThemes` list); apps import it and never keep per-app copies of the token blocks (oconeco-ui#7, ruling 2026-11-08: three supported themes per app, two shared experimental ones; see `app-palettes.md`).
- Type scale: 11 (labels and meta) · 12.5 (tables) · 14 (body) · 16 (section heads) · 20 (page title). Nothing larger on working pages.
- **Reading mode** (the site, public forum pages, briefs and PDFs, About pages) has its own type, measure and spacing scale: see [`reading-mode.md`](reading-mode.md). The "nothing larger" cap above is for working pages only.
- Numbers in tables use `tabular-nums` and are right-aligned; dates are compact (`3 h`, `2 mo`, `10-01`; `yyyy-MM-dd` for earlier years), with the full date and time in the hover card and a fading-green freshness colour (section 5, "Full by default").

### Components (Thymeleaf fragments, not repeated class strings)

*Naming:* `ui/<name>` below is the component's conceptual name. Shipped fragments live in
`oconeco-ui-lib` as `oconeco/<name>` (`table`, `mini-table`, `column-chooser`, `panel`, `empty`,
`button`, `composer`, `hover-card`, `field`); `oconeco/field` (oconeco-ui#136) is the form-input and read-mode half of `ui/field`; edit-in-place and the status slot are not built yet, and corpusminder's `fragments/ui/field` and SAMlytics' `ui/field` are still local copies until each app migrates.

- `ui/button :: btn(kind, label, key)`: primary / secondary / danger / quiet; shows its keyboard shortcut as a `<kbd>` hint.
- `ui/panel`: bordered region with a header band and actions on the right. **Every card is a panel** (2026-11-12): any bordered box with a title, in the main column as much as the side column, is built with `oconeco/panel :: panel`/`panelx`/`panellevel`, never hand-written markup, because a hand-built card silently loses collapse and resize. **Every panel collapses** (chevron in the band, built into the fragment). **Height resize is on by default:** pass `resize-y overflow-auto` plus a `min-h-*` in `bodyClass`. Opt out only for a panel whose content cannot grow (a fixed fact block, a one-line form), and say so in a template comment. Open/closed and height are remembered per user, server-side (`panelStates` model attribute + `oconeco-panel-prefs-url` meta; see the fragment comment). **Panels never resize sideways.** Width belongs to the layout: on `lg` and up, a page with two or three content columns gets a drag handle between the columns, remembered per user the same way; below `lg` the columns stack and there is no handle. That handle is `oconeco/split :: handle(id, defaultPct)` with `oconeco/js/split.js` (built 2026-11-17): drag, double-click to reset, or arrow keys on the focused handle; the start column is held to 30–80%; the width is saved as `widthPct` in the same per-user panel state. The fragment comment has the row markup to copy. Each app's grep lint counts hand-built cards as a ratchet (corpusminder `hand_built_card`). **An index table is not a card** (decided 2026-12-09, guidance review C8): a list or index page's table sits on the page directly, with no panel wrapper and no title band of its own; the page title is the title. The rule above covers titled boxes that hold other content.

- `oconeco/mini-table` is a `panelx` card (oconeco-ui#34): same collapse, resize and `panelStates` behaviour as `ui/panel`, keyed by `<tableId>-card` (also the htmx swap target). Entity icon in `titleAside`, row count in `headerRight`. Migration: callers compile unchanged, but the app registers one `PanelStatesAdvice` bean (oconeco-ui#45; it adds the viewer's `panelStates` to every HTMX response), or a collapsed or dragged panel snaps back to open and full size on every search/sort/page click (register it only through that `@Bean`; never widen an app's component scan to `com.oconeco.ui`, or the advice registers itself a second time); apps with a local copy of the card (corpusminder's `rail-panel`/`railBody`) delete it and call the kit again. `MiniTableModel.heightPx` is now ignored (the body scrolls up to 80vh).
- `ui/field`: label + value + edit control + save-status slot, used by detail pages, inline row edits and edit pages alike ([section 6](#6--editing-autosave-undo)).
- `ui/badge`, `ui/empty`, `ui/toast`, `ui/hovercard`, `ui/table` ([section 5](#5--tables-one-component-driven-from-kotlin)).
- `oconeco/job-progress :: jobProgress(id, job)`: the one status block for any polled long-running job (decided 2026-11-28, oconeco-ui#72; rules in [section 5, "Long-running job status"](#5--tables-one-component-driven-from-kotlin)). Driven by the Kotlin `JobProgress` view model.
- **State pill** (decided 2026-11-24, oconeco-ui#77): a two-state value (Status Enabled/Disabled, Routing opt-in) is **one** `<button>` badge that flips the value when clicked, never a pill plus a separate "Enable/Disable" link. `aria-pressed` carries the on/off state while the accessible name stays constant; hover and `:focus-visible` show it is clickable; an `hx-post` swaps the pill (`hx-target="this"`, `hx-swap="outerHTML"`); a reversible flip runs at once with an Undo toast (P6); only a destructive flip (disabling a key in use) opens the shared native `<dialog>` confirm, never `hx-confirm`. Off is neutral, not red. Not a fragment yet: the markup and every state live on each app's `/admin/ui-kit`, and the working summary is in the skill ("State pill"). First adopter: corpusminder-spring#2710.
- Native `<dialog>` and the HTML `popover` attribute for modals, menus and hover cards; Tippy only where precise positioning is needed. No Alpine.
- **Tooltips are hover cards, never `title=`** (reaffirmed 2026-12-07). The browser's `title=` tooltip appears late, can't be styled, holds only plain text, never shows on keyboard focus or touch, and is read inconsistently by screen readers. Every explanation uses `oconeco/hover-card` (HTML `popover`, opened by ~400ms hover, keyboard focus or `i`): it can hold a heading, a short paragraph, a key hint and a link ("More in the guide"). An `aria-label` or `aria-describedby` still carries the accessible name. The only `title=` left is on `<abbr>` and on the `<title>` element itself. **Icon-only glyphs are covered too** (the visibility lock and globe, glyph cells, row-action icons): hover card, never `title=` (decided 2026-12-09, guidance review C3; `oconeco/visibility` now does this).

## 4 · Keyboard: one registry, one map

A single `keymap.js` owns every shortcut. Pages register their keys with it (scope, key, label, handler) instead of adding their own `keydown` listeners. The `?` overlay is generated from the registry, so the help can't drift from the behaviour. Single-letter keys never fire while typing in an input. The registry refuses browser-reserved combinations at registration time.

**Widget keys are not shortcuts (2026-12-01).** A listener that handles only keys aimed at one control (attached to that control, or delegated and checking the target) (arrow keys and Enter in a combobox, Ctrl+Enter to submit a query box, Enter suppression on one input) may stay raw, marked on the same line with `// keymap-exempt: <why>`. The grep lint does not count marked lines. A listener that acts as a page shortcut (j/k, single letters, Escape for a drawer) is never exempt: register it, or use `keymap.pushLayer` for Escape.

| Scope   | Key                                       | Action                                                                            | Notes                                                                        |
|---------|-------------------------------------------|-----------------------------------------------------------------------------------|------------------------------------------------------------------------------|
| Global  | `Ctrl`+`K`                            | Omnibar, frozen to **Command** mode (in a Heuresis app: reopens the last-used tab, section 7)                                               | Already used in corpusminder and fand-app                                    |
|         | `Ctrl`+`J`                            | Omnibar, frozen to **Ask** (LLM/agent)                                            | Decided (Q3)                                                                 |
|         | `/`                                     | Omnibar in auto mode, on every page                                               | Decided (Q4): one rule, never the page's own search box                     |
|         | `Ctrl`+`/`                            | Focus this page's own search box (table search, mostly); falls back to the omnibar | Decided (Q4)                                                                 |
|         | `?`                                     | Shortcut overlay for this page (outside inputs)                                   | Built from the registry. Typed as the *first character inside* the omnibar, `?` switches it to Ask instead |
|         | `g` then a letter                       | Go to: `g` `h` home, `g` `s` settings, plus app-specific targets            | Gmail/GitHub style; each target also appears in the palette                  |
|         | `Ctrl`+`Z` / `Ctrl`+`Shift`+`Z` | Undo / redo the last saved change                                                 | Only when focus isn't in a text field (the browser's own undo applies there) |
|         | `Esc`                                   | Close the topmost layer: popover, then omnibar, then expanded row, then edit mode | Never navigates                                                              |
| Table   | `↑` `↓` or `j` `k`                  | Move the row cursor                                                               | The cursor is separate from selection                                        |
|         | `Enter`                                 | Open the detail page                                                              | `Ctrl`+`Enter` opens it in a new tab                                     |
|         | `e` or `F2`                           | Expand the row's inline edit panel (focus goes to the first field)                | `Esc` collapses it                                                         |
|         | `x` / `Shift`+`↑↓`                  | Select the row / extend the selection (Space is unbound; decided 2026-12-09, C4)                                           | A bulk-action bar appears when 1 or more rows are selected                   |
|         | `[` `]`                             | Previous / next page                                                              |                                                                              |
|         | `f`                                     | Toggle the filter panel                                                           | Its open state is remembered per table                                       |
|         | `i`                                     | Show the hover card for the current row                                           | The keyboard equivalent of hovering                                          |
| Editing | `Tab` / `Shift`+`Tab`               | Next / previous field (saves the field you leave)                                 |                                                                              |
|         | `Ctrl`+`S`                            | Save now (on an edit page: save and stay)                                         | Prevents the browser's "save page" dialog                                    |
|         | `Ctrl`+`Enter`                        | Submit (create page, comment box)                                                 |                                                                              |

This table is not exhaustive. Also bound: `o` (open detail), `v` (Basic/Advanced view), `z` and Shift+J/K (panels), Alt+Down and Alt+Left/Right (Heuresis dialog), Ctrl+Shift+F (Content tab). The `?` overlay, generated from the keymap registry, is the complete list.

### Remappable shortcuts and profiles (added after your question)

- **Every action has an id** (`omnibar.ask`, `table.nextPage`), a label and default bindings. Your overrides are stored server-side, so they follow you across browsers. The `?` overlay and the `kbd` hints on buttons always show *your* bindings.
- **A Settings → Keyboard page** lists every action. To change one, you press the new key. It warns on a clash with another action, and refuses keys browsers never hand to a page (Ctrl+W, Ctrl+T, Ctrl+N, Ctrl+Tab).
- **The profile is suggested from browser + OS, not OS alone,** because the same key means different things in different browsers: Ctrl+1–8 switches tabs in Chrome on Linux but does nothing in Firefox on Linux, where Alt+1–8 does. The page reads the platform and browser on first visit, suggests the matching profile, and you accept it or pick another.
- **The default profile avoids modifier+digit combinations entirely,** so it works everywhere: single keys, `g`-sequences, and `Ctrl`/`⌘` + letter (written as "Mod", meaning Cmd on a Mac and Ctrl elsewhere). Starter profiles: **Standard**; **Vim** (`j` `k`, `g` `g`/`G`, `/`); **Number-row** (digits for region jumps, with the modifier picked per browser and OS, which is your Alt‑vs‑Ctrl idea). Add more only if they're used.
- **Library:** `tinykeys`, about 1 KB. It handles the "Mod" mapping and multi-key sequences, so the registry stays small.

**Ctrl+F:** left to the browser (Q5, decided). On dense pages, the browser's find-on-page is one of the most useful tools you have; `/` covers app search and `Ctrl`+`/` page search.

**Alt+←/→ while the Heuresis dialog is open (decided 2026-12-09, guidance review X1):** accepted. The keys switch tabs and so shadow the browser's Back/Forward, but only while the dialog is open; closed, the browser keeps them. This is the one accepted exception to the Alt+letter/Alt+digit avoidance above, and any new key that shadows a browser shortcut must be recorded here the same way.

**Pages with their own search box** (what `Ctrl`+`/` targets): every index/list table, the search page itself, the search-compare page, and pickers with a filter field (concept tree, hierarchy browser). A page with none falls back to the omnibar.

## 5 · Tables: one component, driven from Kotlin

Today every list page hand-writes its markup, so each one drifts a little. Instead, a controller builds a `TableModel` (columns, rows, sort, page, filters, search engines, row actions) with a small Kotlin builder, and one fragment, `ui/table :: table(${table})`, renders every table. Consistency then comes from code, not discipline.

### Primary field

Every entity exposes `displayLabel` through a Kotlin interface (`Labeled`): label → name → title → url → a fallback such as "Untitled \#id". It's always the first column, always linked to the detail page, and the sort default unless something better fits.

### Ids and timestamps

No id column. The hover card on the primary field shows id (with a copy button), uuid, created and updated (who and when). It appears after a ~400ms hover *or* when the field gets keyboard focus (`i`). Built as an HTML popover, not a `title=` attribute.

### Paging and sorting

Spring's native parameters: `page`, `size`, `sort=label,asc`, so `Pageable` resolves them with no glue. Clickable headers with ▲/▼ and `aria-sort`. **Every column sorts** (reaffirmed 2026-12-07; corpusminder's forum Content table had none of Title, Corpus, Forum or Type sortable), in every table and sub-table, `oconeco/table` or hand-written. A column that can't sort says why in its header hover card: an exception with a reason, never the default. Page size defaults to **20**; choices 10/20/50/100/200 for everyone, plus 500/1000 for POWER_USER and above (decided 2026-10-14, issue #1329). The server enforces the role limit: a larger `size` is clamped to the caller's maximum, never trusted from the URL. A heavy page may cap lower, with a stated reason, but never higher. Pagination bar at the top and bottom (the existing skill's rule, kept).

### Filters

A panel above the table, built with `oconeco/filters :: panel(...)` (every card is a panel; decided 2026-12-09, oconeco-ui#191). **Filters apply on change: there is no "Filter" button** (operator report: choosing Stage 0 did nothing until a button that did not look clickable was pressed). A select, checkbox, radio or date control applies the moment it changes; a text box applies 300 ms after the last keystroke, or at once on Enter. The request is an htmx GET into the table's in-place swap target with `hx-push-url`, so the URL carries the filters and a reload shows the same rows; every filter change goes back to page 1 and keeps the table's current sort, columns and size. A `<noscript>` Apply button keeps the form usable without script.

The panel is collapsed by default, **unless a filter is active, then it is open**. Its band title shows the active count ("Filters (2)") so a filtered view never looks unfiltered, and updates with every change. While a filter is active a real **Clear filters** button (`btn-secondary`, not a text link) shows; it resets every field and applies. The table's own loading cue shows during the request. `f` toggles the panel; Esc inside a field does not clear it (use `type="text"`, since Chrome clears a `type="search"` field on Esc). Open/closed state is remembered per user per table.

### Search engines

Chips: **Keyword · Solr** (on by default) and **Semantic · pgvector**, plus Solr semantic and Postgres FTS when you add them. The selection is remembered per user per table. With 2+ engines on, the table's search bar offers a **side-by-side compare** (Q6, decided): one narrow column per engine showing rank, primary field and a one-line snippet, so you can scan for differences. Items found by only one engine are highlighted, and hovering an item highlights the same item in the other columns. It reuses the existing `search-compare` page's logic. A merged rank-fusion list with engine badges is a possible later addition, not the first build.

### Saved preferences

One server-side table, `user_view_prefs(user_id, view_key, prefs jsonb)`, covers columns shown, density, page size, filter panel open, engines and sort default. It replaces localStorage and the unused `preferDenseCrudTables` flag, and follows you across browsers. **Boundary with panel state (decided 2026-12-09, guidance review G2):** both stores stay. Table view state (columns and their order, sort, page size, density, engines, filter panel open) goes in `user_view_prefs`. Layout state (panel fold and height, column splits, omnibar/Heuresis box, frame) goes in `PanelState`. A new preference picks the store by that line, and never `localStorage`.

- **Each save replaces the whole view.** The page posts its complete current view state; a blank field means "no preference, use the app default". Last save wins, with no per-field merge.
- **Read only on a fresh load** (P7). Nothing pushes saved preferences into an open page, so two tabs on the same table keep separate settings, and the next fresh page gets whichever tab saved last.

### Inline editing

Your lean, adopted: an **expandable row** containing a compact subset of the edit form (the same `ui/field` fragments), with autosave per field. In-cell editing is reserved for one or two "hot" columns per table (status, a tag), declared in the `TableModel`, as in vocabulary triage.

### Full by default; rows are one line (decided 2026-11-19)

Prompted by corpusminder's forum Discussion table (a 50px "Linked to" column wrapped every row to ~250px) and SAMlytics' watchlist workspace (a non-wrapping snippet pushed the action columns off the card). Both come from letting cell content set the table's width.

- **Every table is a full table** built with `oconeco/table`: Table settings menu (rows per page, columns), sortable headers, filters, search, pager top and bottom, click-to-expand rows. **The filtered item count is always at the bottom ("0 items" when nothing matches) and also at the top on `xl` (1280px) and wider for tables with 6 or more body-content columns** (data columns; not select, expand or actions); `TableModel.showTopCount` forces it on or off; below the threshold the top bar keeps Previous/Next and drops only the count text (2026-11-28, oconeco-ui#102). A **simple list** is an opt-out declared in the `TableModel` with a one-line reason in the code, the same way a panel opts out of resize; each app's lint counts opt-outs as a ratchet. When a simple list "makes sense" is worked out case by case.
- **Content never sets the table's width.** The table is `width: 100%`; the primary column takes what is left; a column with a declared width keeps it; every other column fits its content up to a cap (its `maxWidthRem`, else 16rem), and text past the cap is cut off. `oconeco/table` does this by default (2026-11-20, PR #82: browser auto layout with caps, because fixed layout splits unsized columns evenly and starves the title column). `table-layout: fixed` is fine where every non-primary column has a width. Either way, action columns can't be pushed out of view.
- **A collapsed row is exactly one line.** Every text cell is cut off with "…" (`truncate`, plus `min-w-0` on flex children); never wrapped, never scrolled, never `line-clamp-2` in the collapsed row. The fuller text is in the cell's hover card (popover after ~400ms or on keyboard focus; never `title=`).
- **The label is the only link; the leading glyph expands (changed 2026-11-28, oconeco-ui#107).** The primary field's text is a real `<a>` to the detail page (so Ctrl/middle-click opens a new tab). It replaces the trailing ↗. The row's type glyph, at the start of the row, is a button that expands or collapses the row (`aria-expanded`; in a details-panel workspace it loads the panel). One glyph, not separate view and edit glyphs: detail pages are editable in place (P5). There is no separate expand-chevron column: an open row shows `aria-expanded` on the glyph button plus a left accent border and a raised background on the row.
- **Click anywhere else (or on the glyph) expands the row** to 3–5 lines (fuller excerpt, the full text of cut-off cells, author and origin, and the compact edit form from "Inline editing"). One row open at a time. A click that ends a text selection does nothing. Keys (decided 2026-12-09, guidance review C4; the code already behaves this way): `e`/F2 expands the row for editing, `x` selects it, Enter opens the label link, Esc collapses. Space is not a table key; on a focused glyph button, Space and Enter activate the button natively and expand the row.
- **Row actions are glyphs** in a narrow last column. Each has a hover card with the action's name and key, and an `aria-label`. More than three: the rest go in a ⋯ menu.
- **A two-state value is one clickable pill, never a pill plus a toggle link** (2026-11-24, oconeco-ui#77): Status (Enabled/Disabled) and Routing opt-in are a `<button aria-pressed>` badge that flips on click; see "State pill" in section 3.
- **Badges never wrap or clip.** Use a short label, or a glyph plus a word ("✦ Suggested"), with the full wording in the hover card. Size the column for the short label.
- **Long text** (titles, notes, descriptions in a cell): cut off on its line; the hover card shows up to about a paragraph (~400 characters), then "…". **Superseded 2026-12-07: no "Show all" button or overlay.** The expanded row itself shows the full content: it grows to fit the text (scrolling inside the panel past about half the panel height) and shows every field the collapsed row cut off, plus fields the row has no column for (snippet, topics, source, tags). Key `o` opens the detail page. An expanded row must show something the collapsed row does not; a table with nothing more to show has no expand.
- **Density yields to importance, rarely.** A table may break the one-line rule only for the content that is the reason the table exists, and each exception is named here. Known exceptions today: one.
  - **Snippet line:** a table of search or match results may give each row a second line holding the matching snippet, spanning every column after the leading glyph, with matched terms highlighted and cut off at one line. Nothing else goes on that line.
- **Header help:** any column header that isn't self-explanatory, and every glyph column, gets a hover card saying what the column is, its possible values and why a cell may be blank.
- **A near-constant column becomes a filter.** When nearly every row shows the same value (Active = Yes), the column is hidden by default and becomes a filter defaulting to that value.
- **Dates in the future** use the same compact form as past dates, with an "in" prefix: `in 3 d`, `in 2 wk` (decided 2026-12-09, guidance review C5; matches `Cell.agoCompact`), and switch to `yyyy-MM-dd` more than a month away. **Deadlines** (due, response, closing) are coloured by side, not age: future is green (`--due-open`), past is brown (`--due-closed`, with the word "closed"). Brown, not orange: orange is `--warn` in corpusminder; purple is the fallback if brown fails the colour-distance check. Never blue (reads as a link) and never red (reads as an error). The words always carry the meaning.
- **Per-row data is edited on the row.** Notes, verdicts and tags live in the expanded row or as inline glyphs, never in a form above the list. A form that creates a row (add by id) is a "+ Add" button that opens a one-line composer.
- **Workspaces with a details panel** (list or lists above a full-width details panel): a row click loads the details panel instead of expanding the row; the panel is the expansion. Rows stay one line (plus a snippet line).
- **Dates (compact form, decided 2026-12-07):** `now`, `12 min`, `3 h`, `2 d`, `3 wk`, `2 mo`, `1 y` (`Cell.agoCompact`), or absolute `MM-dd` for the current year and `yyyy-MM-dd` for earlier years (`Cell.dateCompact`). The full form, e.g. "2 months ago — Tuesday 2026-10-03 15:15 EST" (server zone, weekday, 24 h), is always in the hover. **Empty and zero cells** (`—`, `0`) render muted at about 25% opacity (`.cell-empty`), visible but not competing with real numbers. **Column header help:** a column's `title` renders as a header hover card, never `title=`. **Row hover** is an accent tint (`hover:bg-accent/10`), visible on every theme, distinct from the keyboard cursor and the expanded-row bar. **No fake glyph:** a table with no expand mode draws its `entityIcon` or nothing, never the generic expand arrow. Freshness colour: one green that fades with age, as theme tokens `--fresh-1`…`--fresh-4`, kept apart from `--ok/--warn/--bad` (old is not an error). Each table picks a **fast** scale (days and weeks: discussion, jobs, inbox; under 48 h · under 7 days · under 2 weeks · older) or a **slow** scale (months and years: documents, corpora). The words always carry the meaning; colour only reinforces it.
- **Columns:** pick in the Table settings menu (built); reorder with the move up/down buttons (or Alt+↑/↓) in the menu. **No drag reorder and no edge resize** (decided 2026-12-09, guidance review C2, closing Q5). The order is saved with the other view preferences.
- **Build order,** cheapest and most useful first: one-line rows with fixed layout and hover cards › click-to-expand › dates and freshness › glyph actions › column reorder and resize last.
- **Every table option ships with a browser test that drives it** (a `tests/js/specs/*.spec.js` that, for example, resizes a column, reloads and checks the width). Pull requests run the browser specs only when lib JS, lib templates or `tests/js` change; a nightly run covers all of them.

Questions Q5–Q10 are all decided (Q5–Q7 on 2026-12-09 with the recommended answers, guidance review C2):

- **Q5 column reorder and resize (decided 2026-12-09):** move buttons only; no drag reorder, no edge resize.
- **Q6 who switches a table to simple (decided 2026-12-09):** (a) developer opt-out with a reason only. Alternative: also a per-user Full/Simple toggle.
- **Q7 destructive row actions (decided 2026-12-09):** (a) glyph only, since Undo covers mistakes. Alternative: glyph plus a short word.
- **Q8 row verdict vs boost/bury (decided 2026-11-19):** each row's inline widgets are the verdict (yes / no / unsure, plus note and tag); boost/bury belongs to text (Q10). Yes/no stays in the details view as well.
- **Q9 click on long text (decided 2026-11-19):** the row click expands (or loads the details panel), and the full-content overlay opens from the expanded row.
- **Q10 boost/bury on text (decided 2026-11-19, design issue first):** the same Boost · Bury · Note popover works on text you select by hand **and** on search-engine highlights (Solr `<mark>`s). One signal, two sources: each annotation stores the source document, the text span, the action and whether the span was manual or engine-highlighted, and feeds search terms and context (human-in-the-loop feedback). A lib popover with per-app storage; first built in SAMlytics.

### Panels: resize moves the content, the band toggles, the title explains (decided 2026-12-07)

Seen on corpusminder `/forums/1052`: dragging a card's resize handle only added or removed blank space under its table, the chevron was the only way to fold a card, and nothing said what a card was for.

- **Resizing a panel resizes what is in it.** The panel body is a flex column. A table or list inside it fills the body's height and scrolls inside the panel with its header row sticky and its pager visible. Dragging the handle down shows more rows and dragging it up shows fewer. It never leaves blank space under the content or cuts content off without a scrollbar. A panel whose content is shorter than the dragged height stops growing at the content's height. The saved height is a view preference, like open/closed.
- **A click anywhere on the header band folds or unfolds the panel**, not just the chevron. Controls inside the band (search box, toggles, buttons, links, the count) keep their own click and don't fold it. A click that ends a text selection does nothing. The band shows a pointer cursor and the hover tint. `z` still folds the panel holding focus.
- **Every panel title has a hover card** saying in one or two plain sentences what the card is for: what it lists, where the data comes from, what the count counts, plus its keys and a "More" link to the app guide when there is one. Panels take a `help` argument. The muted explanation line some pages print above a card ("Topics: the subjects people discuss here…") moves into this hover card. A panel without help text is a lint warning, not an error.

### Visibility glyph (decided 2026-12-07, issue #166)

A table or tree-table cell that shows whether a row is private or public uses one shared glyph, `oconeco/visibility :: glyph(state)` (Kotlin: `Cell.visibility(state)`), not a word.

- **Private** is a small lock in the purple token `--vis-private`; **public** is a small globe in plain `text-ink`. Purple, not red (red reads as an error) and not orange (orange is `--warn`); it is the fallback colour the Deadlines rule already names.
- **The words still carry the meaning:** each glyph has a hover card (never `title=`; changed 2026-12-09, guidance review C3), an `aria-label` and a sr-only label ("Private", "Public"). Colour only reinforces.
- **Narrow column:** glyph only, header "Vis" (title "Visibility"), a fixed `widthRem` of about 4.
- **More states** (shared, unlisted) are one `th:case` line in the fragment, plus a token if the state needs its own colour. A state the fragment does not know shows its raw name in muted text, so a new enum value never renders blank.
- **Display only:** the glyph never changes who can see what.

### Glyph cells and stacked dates (decided 2026-12-08, issue #179)

A categorical column with a small, fixed set of values (about 10 or fewer: content type, status, kind) uses a **glyph cell**, not a text badge. A badge such as `WEBPAGE` costs about 90px per row; a glyph costs about 24.

- **Glyph cell:** `Cell.glyph(key, label, colorToken, icon)` (fragment `oconeco/glyph :: cell`): a ~14px icon from the lib icon set, coloured by a theme token, with a **hover card** giving the label (never `title=`; focus + `i` opens it). The label is also in `aria-label` and a sr-only span, and `data-glyph` carries the key, so sorting and filtering keep using the text value. The column is narrow (`widthRem` about 3, header = the column name).
- **Content type** is the shared map `ContentTypeGlyphs` / `Cell.contentType(type)`: webpage, article, PDF, video, email, GitHub issue, GitHub pull request, note, document, blog post, forum post, social media, image, data, code, other (16 in all), each an icon plus a `--type-*` token (`--type-webpage`, `-article`, `-pdf`, `-video`, `-email`, `-github`, `-note`, `-document`, `-blog`, `-forum`, `-social`, `-image`, `-data`, `-code`, `-other`) defined in every theme and held to the 4.5:1 contrast rule. An unknown type shows a neutral dot with its raw name in the hover card, so a new type never renders blank. A new type is one line in the map plus one token per theme.
- **More than about 10 values** (or values that need reading at a glance) keep the text badge (`Cell.badge`).
- **Dates:** default to the stacked form `Cell.dateStacked(instant)` where row height allows two lines: line 1 the compact absolute date (`12-08` this year, `2024-12-08` older), line 2 smaller and muted the compact relative form (`today`, `yesterday`, `4 wk`, `2 y`); the hover card holds the full date, time, weekday and zone. One-line rows (the default one-line table rows) use the single-line `Cell.dateCompact` instead.

### Sub-tables (lists inside a detail page)

A list inside a detail page (a corpus's content, a forum's questions, a job history) is a real table, not a capped list. Any list that can grow past its default size gets the following. A silent "first N" cut-off, or a list that keeps stretching the page, is a bug.

- **10 rows by default** (index pages stay at 20). Same size choices and role clamp as index pages, and the size lives in the table's own Table settings menu.
- **Scrolls inside its panel:** a bounded height with a sticky header, so the rest of the page stays in reach. A pager sits at the top and bottom of the panel and shows "Showing X–Y of Z".
- **Sortable headers.** A **search-as-you-type** box on the panel's header strip (`delay:300ms`) filters the rows by the primary field (for files, by path).
- **Filter chips** only where a column has a handful of values (type, status). Otherwise there is no filter panel.
- **URL state with a per-table prefix**, using Spring's `@Qualifier("content") Pageable` convention (`content_page`, `content_size`, `content_sort`, plus `content_q`), so two sub-tables and the page itself never collide.
- **Alternate views** (for example a fat card list beside a thin table, or a table beside a tree) are a toggle on the panel header, written as `<prefix>_view`. The last view chosen is a saved view preference. Every view keeps the same columns, search and paging rules.
- **Row click expands; it doesn't navigate** (changed 2026-11-19; see "Full by default"). The label (and Enter) opens the detail page; the leading type glyph expands the row, the same as a click on the whitespace. The expanded row is an in-place accordion with more fields and a preview (summary or first lines).
- **Pipeline-status glyphs:** one compact glyph per processing stage (for example analysed, embedded), with counts where they help. The cell is empty when the stage hasn't run. The stage's last-run date goes in the glyph's hover card. Sizes show the most useful number (text size), with the other one (file size) in the hover card.

### Tree tables (decided 2026-11-28, issue #106)

A hierarchy (forums, concepts, a folder of folders) is the same `oconeco/table` with `TableModelBuilder.tree(...)`, not a separate, sparser tree widget: same columns, search and filters, the rows nested under their parents.

- **Rows:** send them in pre-order with `TableRow.depth` (and optionally `parentId`, `childCount`, `expanded`). The first cell indents about 1rem per level, then a ▸/▾ toggle (a same-width spacer on a leaf, so labels line up), then the leading glyph and label. A parent shows its child count.
- **Collapse is client side** (`table-tree.js`): nothing is requested for rows already rendered. Initial state comes from the builder: parents above `expandToDepth` (default 1) open, `expandAncestorsOf` opens the path to a selected node, `TableRow.expanded` overrides one row.
- **Keyboard (ARIA treegrid):** ← collapses an open row, else moves to its parent; → expands a closed row, else moves to its first child. j/k skip rows hidden under a collapsed parent.
- **Sorting and paging are off**, with a note saying so: a sort or page boundary would cut a subtree apart. Search and filters still apply, and a matching descendant keeps its ancestors: the controller passes the whole tree through `TreeRows.keepMatchesWithAncestors`, which keeps matches plus ancestors and opens them.
- **Polling rows are rejected:** a tree table can't have a row with `pollHref`; `build()` fails fast. A polled row is swapped in with the server's first-render open/closed state, which would undo the viewer's collapse or expand. Poll a non-tree table instead.
- **Not yet:** lazy subtrees (`childrenHref`); a parent with a non-zero `childCount` but no child rows renders as a parent with nothing under it.

### Long-running job status (decided 2026-11-28, oconeco-ui#72)

A job status that shows only a state word ("Job 4962: RUNNING") cannot tell a working job from a stuck one. SAMlytics' Term Triage page did exactly that for a 32,118-document run (SAMlytics#713 is the app-side fix). **Every polled job or status fragment shows verifiable progress:**

- **While running:** `n of N (pct%)` with a progress bar, plus succeeded / failed / skipped counts wherever the backend has them; the current step or stage label when the job has steps; elapsed time, rate (items/min) and ETA.
- **Proof the poll is alive:** "last checked HH:mm:ss", so a frozen poll is visible.
- **Stall warning:** when the count has not moved for a set interval (default 2 minutes, per-job override), the block shows a warning saying how long it has been. The "last moved" time is stored on the job record, not on the poll, so a reload does not reset it.
- **Unknown total:** show the count without a percent or ETA; never invent a total.
- **On finish:** duration, outcome counts, an error summary if it failed, and a link to the results. The block then stops polling.
- **Polling:** about every 5 seconds, by the fragment re-fetching itself with `hx-swap="outerHTML"`; the terminal render simply omits `hx-trigger`, which is what stops it. The poll endpoint returns the same fragment as the full page (section 9, "Page and fragments live in one file").
- **Built, not hand-written:** controllers build a `JobProgress` (`com.oconeco.ui.job`) and render `oconeco/job-progress :: jobProgress(id, job)`. Percent, rate, ETA and stall logic live in that Kotlin class and are unit-tested once, so apps do not re-derive them in templates. A job that finishes for the viewer who started it still raises the existing `job-finished` toast (`job-toast.js`).

### Word cloud sizing (decided 2026-12-07, oconeco-ui#168)

Word size must visibly follow occurrence count, in compact cards too. Corpusminder's forum Words card passed a 12 to 16 px range and every word looked the same. Compact chip lists therefore use tiers, not a continuous scale.

- **Tiers by rank:** words are ranked by count and split into thirds by rank (equal numbers of words per tier), never by count value: counts are heavily skewed, so value thirds would put almost every word in the bottom tier. Words with equal counts share a tier.
- **Three sizes:** one font size per tier, default 12, 15 and 19 px (`tiers: [12, 15, 19]`). The smallest stays at 12 px, a readable floor.
- **Three emphasis steps:** inside each tier, split again by rank: bottom third in muted ink (`--ink-muted`), middle third regular, top third semibold (600). So 9 or more words show 9 distinct looks in rank order; fewer than 3 words still render.
- **Muted ink, not opacity:** 50% opacity fails the 4.5:1 text contrast rule on the themes; `--ink-muted` is checked per theme.
- **Scope:** tiers are the default for `view: 'chips'`; a caller opts out with `tiers: false` (continuous scale, 12 to 26 px). The full-size `view: 'cloud'` keeps the continuous square-root scale (11 to 33 px, top quarter semibold).
- **Counts:** the tooltip always reads `text (count)`. `showCount: true` adds a small muted count after each chip, for cards where the number matters.
- **Contrast:** words keep the theme accent (`--oc-cloud-fill`), the count and the bottom step use `--ink-muted`; both must stay at 4.5:1 on every theme.

### Also standard

Sticky header · checkbox column + bulk-action bar · column chooser (pick, and reorder with move up/down buttons or Alt+↑/↓; `cols=` order is the column order; Reset to default) · empty state that says why it's empty ("No concepts match 'foo' with 2 filters, *clear filters*") · loading indicator on the table only · an error row instead of a blank table.

### Detail pages (decided 2026-10-22)

Built and reviewed on corpusminder's question page (#1476: thread and triage layouts) and corpus page (#1492). The `ui/panel`, `ui/empty`, `ui/button` and `ui/composer` fragments named below are built (corpusminder #1523) and live in this repo's `oconeco-ui-lib`, under `templates/oconeco/`: call `oconeco/panel :: panel(...)`, `oconeco/empty :: empty(...)`, `oconeco/button :: btn(...)` and `oconeco/composer :: composer(...)`. A panel that needs controls right after its title (a badge, a view toggle, a search box) calls `oconeco/panel :: panelx(...)`, which takes a `titleAside` before `headerRight`. A panel nested under another heading calls `panellevel(..., cueClass, cues, 'h3')` (last argument `h2`-`h6`, default `h2`) so the outline does not jump backwards. Use them; never copy their markup. Every panel collapses, and side-column panels should also be height-resizable (section 3, `ui/panel`). Every state renders on corpusminder's `/admin/ui-kit`.

- **Header panel.**
  - **The band:** a small type label ("Corpus", "Question"), status and version badges, the source or owner, and "edited 3h ago" (exact time in the hover card). Actions sit on the right, in the order primary › secondary › quiet › danger, with the ☰ menu last.
  - **Below the band:**
    - the title (16px semibold; the breadcrumb ends with the id, never a second title)
    - the description, capped at 80ch
    - **one label/value grid of every scalar fact**, two label/value pairs per row on wide screens and one on narrow. No stat slabs and no separate notes box.
  - **Labels must look like labels** (2026-11-19): in a fact or metadata grid, labels sit in a narrow left column (about 20%) on a `bg-band` fill in semibold 12.5px; values sit in the wide right column in `text-ink` 14px on `bg-surface`. A label and its value are never the same weight and colour.
  - **Long text fields** (description, body): the label goes above, not beside; the text fills the container's width in plain `text-ink` on `bg-surface`, framed by a tinted band, with matched terms and sentences highlighted when the page came from a search.
  - Each fact appears once on the page.
  - **Use the width** (2026-12-07, from corpusminder `/content/{id}`): the fact grid spans the header panel, two to four label/value pairs per row by width, never a fixed-width box leaving half the page empty. No coloured fill behind the whole grid (the orange fact box); only the label column is tinted. Description, notes and tags sit side by side with the rail on `lg`+, not stacked down the left half.
  - **Danger is quiet until asked.** Delete is the last action in the header band (or in the ☰ menu), drawn as a muted glyph or ghost button in `--bad` text with a hover card, never a filled bright-red button at the foot of the page. Soft delete with an Undo toast (P6).
  - **Every button is `oconeco/button`** in the theme's accent or ghost style. No raw browser-blue or literal-colour buttons ("Add" next to the tag box); a small inline add uses the ghost style or Enter in the input.
- **Main area: a wide column plus a narrow rail** (about 2/3 and 1/3 on `lg` and up; stacked below). The wide column holds what the entity contains or is doing: content, conversations, jobs, ledgers. The rail holds settings, sharing, links and launch actions. Columns are flex-wrap with a min width, so they stack on narrow screens.
- **Alternate layouts** for an entity that lives in a list (a question in a forum): a header toggle (`?layout=`) adds a triage layout. In triage the sibling list is a left column, and `j`/`k` move through siblings without leaving the page. The default layout stays the plain wide + rail one.
- **Panels.** Every section is a bordered panel with the same thin band header (`bg-band`, 14px semibold title, a count or toggle on the right). No `shadow p-6` cards, and no 18px+ section headings.
- **Empty panels start collapsed; the viewer's choice sticks** (decided 2026-12-04, oconeco-ui#142). A panel whose content is essentially empty (no rows, no text, only an "add" form) is called with `defaultOpen=false` (`panel :: panelopen`), so it shows its band with the add action and key and nothing more. Once a viewer opens or closes a panel, that is saved per user, server-side, long term, and it always wins over the empty or non-empty default, in both directions. At most one composer is open by default: the page's main next action.
- **Basic / Advanced view** (decided 2026-12-04, oconeco-ui#142). A detail page may mark panels advanced (`panel :: panelview(..., advanced, advancedCount)`) and puts one `oconeco/view-mode :: viewMode(pageType)` toggle in its header. **Basic** (the default for a new viewer) hides advanced panels; **Advanced** shows everything. The choice is saved per user, server-side, per page type (all question pages share one setting). Hidden panels never hide data silently: when any hidden panel holds items, Basic shows one muted line ("Advanced view: 2 citations"; a panel with an unknown count adds "1 more section") that switches to Advanced. A deep link to a hidden advanced panel shows Advanced for that visit without saving it. The toggle has the visible label "View" and the key `v`, registered through `keymap.js`.
- **Action lists** are rows, each with a trailing tag saying what a run costs or does (free · LLM $ · local LLM · eval), never a wall of buttons. Expensive or destructive runs open a native `<dialog>` confirm until undo covers them.
- **Actions are `ui/button`s with a `<kbd>` hint.** Reversible ones run immediately and show Undo. A status change is edited on its badge. Key hints show the platform's modifier (Ctrl on Linux and Windows, ⌘ on Mac), generated by `keymap.js`.
- **Links:** underline only in running text. Nav, breadcrumbs, tables and chips use the accent colour, underlined on hover or focus. A row opens its detail page through its label link, and clicking anywhere else (the leading glyph included) expands it (see "Full by default; rows are one line").
- **Composer:** one `ui/composer` (textarea, Markdown preview toggle, Ctrl+Enter submits), opened by one key per kind (`a` answer, `c` comment).
- **Loading and errors:** every `hx-*` region has an indicator. `htmx:responseError` shows an inline error with Retry in that region, never a blank swap. Error pages keep the app chrome.
- **Header chips:** any persistent scope or context chip has a visible label or hover card saying what it scopes, and a key to change it.
- **`whitespace-pre*` goes on the leaf, never a container** (decided 2026-12-06, oconeco-ui#160). Put `whitespace-pre-wrap` (or `-pre`, `-pre-line`, `white-space: pre*`) on the element that holds only text (`<span th:text>`). On an element with child tags (`<dd>` around `<a>`, `<code>`), the template's own newlines and indentation render and every row grows tall. `<pre>` is exempt; a real exception carries `data-allow-pre-children="<reason>"`. Checked by `tests/templates` (see `oconeco-ui-lib.md`, "Template lint").
- **Lists inside the page** follow Sub-tables above. A list cut short without a pager says "newest N of M", and that is duct tape to replace.

## 6 · Editing, autosave, undo

### One field fragment, three places

`ui/field` renders a field in read mode. Click, `Enter` or `F2` switches it to edit mode in place. The same fragment builds the detail page, the expanded table row and the full edit/create page. Create is the edit page with an empty object: its first save creates the record, then the page switches to the record's URL and to autosave mode, so you never re-enter fields.

### Autosave mechanics

- One endpoint per field: `PATCH /x/{id}/field/{field}`, the shape four controllers already used (decided 2026-10-14; this replaces the earlier `PATCH /x/{id}/fields` map, which nothing needed). The per-entity `when` blocks move into one shared editable-field definition (epic #1324). It validates (Bean Validation) and returns the re-rendered field fragment: saved state, or the field with its error message (HTTP 422).
- Selects, checkboxes and dates save on change; text fields save on blur, or 800ms after the last keystroke for long text. `hx-sync="this:replace"` stops overlapping saves from racing.
- Each field has a status slot (saving… / saved ✓ / error · retry), announced through `aria-live`. No toast for ordinary saves (Q9).
- Lost-update protection: the entity's `@Version` travels with the field. A stale save returns 409 and the field shows "changed by someone else: theirs / yours", never a silent overwrite.

### Settings pages (decided 2026-12-09, guidance review G1)

An operator-settings page (SAMlytics `/admin/settings` is the example to fix; not re-verified here) follows one pattern:

- **One panel per settings group** (`oconeco/panel`), each row a label on the left and its control on the right.
- **Autosave per setting**, using the field mechanics above: a change saves at once and shows the quiet status slot.
- **Booleans are toggles or state pills** (see the State pill rule), never a full-width select with its own Save.
- **A Save button appears only for dependent multi-field settings** (several values that are valid only together, such as host + port + credentials), and then once per group.

### Undo / redo: recommended approach

Autosave means every change is already in the database, so undo has to reverse *saved* state, not form state. That rules out a purely browser-side undo stack. Recommendation: **a small field-level change ledger of our own**.

| Option                        | How undo works                                                                                                                                                                                                                                                                                                                 | Verdict                                                                                                                                                              |
|-------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Own change ledger **decided 2026-10-14** | Every autosave writes `edit_event(entity_type, entity_id, field, old_value, new_value, user_id, group_id, at)`. Undo applies `old_value` only if the field still holds `new_value`, otherwise it reports a conflict. Redo re-applies. The undo stack is per user; retention keeps whichever is larger, the last 50 groups or the last 24 hours, and a nightly purge drops the rest (decided 2026-10-15). A bulk action is one group, so one undo. | Small, explicit, and it doubles as a per-record "History" panel. Fits the existing "no hard deletes" decision: a delete becomes a soft delete, and undo restores it. |
| Hibernate Envers              | Audit table per entity (`_aud`) and whole-entity revisions; undo means restoring a revision.                                                                                                                                                                                                                                   | Good audit trail, but coarse undo (whole entity, not a field), a table per entity, and it misses the ~16 raw-JDBC writers.                                           |
| Javers                        | Snapshots objects and diffs them; undo means reapplying the previous snapshot.                                                                                                                                                                                                                                                 | Field-level diffs, but heavy, and it's another persistence model to learn.                                                                                           |
| Browser-only stack            | Keeps edits in JS memory.                                                                                                                                                                                                                                                                                                      | Lost on reload, can't undo across pages, and wrong under autosave.                                                                                                   |

UX: `Ctrl`+`Z` outside text fields undoes your last saved change on any page. Deletes and bulk actions show a toast, "Archived 12 concepts · Undo", for 10 seconds. A History panel on each detail page lists that record's ledger.

**Not the existing audit table (decided 2026-10-14).** corpusminder already has a database-trigger audit, `searchable_entity_change_history` (V77/V78): whole-row before/after snapshots on 21 tables, about 53 GB, with the actor usually recorded as `system`. It can't answer "my last change" reliably and is too coarse and too large to drive undo, so the ledger is a separate small table. The audit stays admin-only (`/admin/history`), and phase 3 neither reads nor writes it. Pilot page: forum detail (epic #1324).

## 7 · Omnibar: command, search, ask

**Moving to Heuresis (decided 2026-11-30, build step 1 shipped 2026-12-01, step 2 2026-12-01, step 2b Web tab 2026-12-05).** The omnibar becomes one floating, tabbed search dialog, working title **Heuresis** (proposal `docs/proposals/2026-11-30-omnibar-tabs.md`, which has the full design and Sean's answers Q1–Q6). An app turns it on by adding `heuresis` to `data-omnibar-features` on `#command-palette-input`; until every app has, the chip-and-dropdown rules further down still describe the apps that have not. Rules (steps 1 and 2):

- **The header input is a launcher only (Q6).** A click, Enter, ArrowDown or a typed character opens the dialog; typed text moves into the dialog's own input. There is no dropdown under the header any more.
- **The dialog is a non-modal `<dialog>`** (`show()`, never `showModal()`): the page stays readable and usable behind it. Its tab strip drags it, its bottom-right corner resizes it, and it is clamped to the viewport on every open. `Esc`, the × button or a click outside closes it and returns focus where it was; it never navigates.
- **Tabs say what you are looking for.** **All** (auto mode, today's Command and Search results), **Pages & Actions** (Command, frozen), **Content** (documents and passages from the omnibar search endpoint; needs `search`), **Records** (forums, topics, questions, answers and comments only, from the entity endpoint; needs `jump`), **Web** (external-engine results: Search frozen with the forced-web flag, the same request the Web toggle sends, with the source site on each row and the no-engine notice; needs `search`; the Web toggle and the tab are one state), **Ask** (needs `ask`) and **Glossary** (what does a term mean here, from the concept descriptions the viewer can see, else a labelled LLM answer; needs `glossary`; `=` prefix; Enter runs it, typing never does). An app shows only the tabs whose feature word it has. Concepts and Chats arrive in build steps 3–4; the Content tab's header carries a **"Meaning, not just words"** checkbox (a real label, so the text is clickable; reachable by Tab) that adds `semantic: true` to the search request. Each such request costs an embedding call, so it is sent only on Enter (the first Enter runs the meaning-based search, the next opens a row) or when the box is ticked on a query already committed with Enter; as-you-type calls never carry it; ids and data attributes use `heuresis` (`data-heuresis-tab="pages"`) so the eventual production name is one search-and-replace.
- **All only lists (Q5).** The auto-mode classifier below may still turn All's list into Search results, but it never switches to Ask by itself: asking is the Ask tab, `Ctrl`+`J` or the `?` prefix.
- **Keys:** `Ctrl`+`K` opens on the last tab used, All the first time (Q3); `/` opens All; `Ctrl`+`J` opens Ask; `Ctrl`+`Shift`+`F` opens Content (pressed again on Content it toggles web results); `g f`/`g t`/`g q`/`g a`/`g c` open Records prefilled; `Alt`+`←`/`→` switch tabs from anywhere in the dialog (Q4; plain arrows on a focused tab too), and `Tab` moves between the dialog's controls. The prefixes `>` `?` `#` still work and land on Pages, Ask and Content.
- **Saved per user, server-side:** position, size and last tab go through the panel prefs endpoint as `PanelState` `leftPx`/`topPx`/`widthPx`/`heightPx`/`tab`/`semantic` for panel id `heuresis`, one field per PUT, and come back to the page as the launcher's `data-heuresis-state` JSON. Never localStorage.
- Styles are `oconeco/css/heuresis.css` (token colours only); behaviour stays in `command-palette.js`.
- **"Search in" row (oconeco-ui#172; an app with `jump`):** one row of toggle buttons under the input on the All and Records tabs, one per record kind the app's `GET /api/v1/me/palette-types` returns (labels come from the API, nothing is hard-coded). A toggle saves the whole choice with `PUT` (server-side, per person, so it survives a reload) and the next lookup uses it with no reload. The API's `Web` kind is the hand-off toggle: off by default, no server results; while on, a typed query gets one last row "Search the web in Discover" that opens `/discover?q=<text>`. The palette never calls a web engine. A caller the API refuses (an API key, 403 on read) sees no row; a GUEST's refused save puts the choice back and disables the row. Keyboard: the buttons are in the Tab order, and `Alt`+`Down` (`omnibar.search-in`) moves focus to the row.

### Before Heuresis (apps that have not opted in)

*This subsection is retired once corpusminder and fand-app both use Heuresis (decided 2026-12-09, guidance review X2); until then it stays for apps that have not opted in.*

One input, three modes. A chip at its left edge shows the current mode: ⌘ Command ⌕ Search ✦ Ask.

- **Auto mode** (opened with `/` on any page, or by clicking): the mode follows what you type, live.
- **Frozen mode:** `Ctrl`+`K` opens frozen to Command, `Ctrl`+`J` to Ask. Frozen lasts until you dismiss the omnibar (`Esc` or a click outside), as you described. `Tab` on the mode chip cycles modes and also freezes. Typing a prefix freezes too: `>` command, `?` ask, `#` search.
- **Search** scope follows context: the current app, plus the current corpus/forum if the search-context pills are set. Results are grouped by entity type.
- **Ask** hands the text, plus the current page's context (entity, selection), to the agent and opens the answer in a side panel, not a new page.

### The input classifier

The technique is *intent classification*, or query routing. Build it in stages behind one server-side interface, `QueryIntentClassifier`, so implementations can be swapped and compared:

1.  **v1, rules in the browser (\<1ms):** a prefix wins. Then: ends with "?", or starts with who/what/why/how/can/should/compare/summarise, or is longer than ~7 words → Ask. A strong fuzzy match against command and screen names → Command. Everything else → Search. Rules are easy to read and tune, and probably right most of the time. This drives the live mode chip as you type.
2.  **v2, a small learned model:** once there's data, log (typed text, auto mode, mode you actually used). When you override a mode, that's a labelled example. Train a tiny classifier on embeddings the app already computes, or kNN against labelled examples in pgvector. It runs server-side in a few milliseconds. The rules stay as a fallback.
3.  **Shelved: JEV** (Q12; shelved 2026-10-07 because it is hosted-only and query text would leave the box. When the learned stage comes, the preference is a classifier built and tuned locally.) TypeSafe AI's "System One" classification model, announced 2026-09-28: 70–500ms per call, about $0.04 per million input tokens, API-only early access (no self-hosting, size or licence published). These are vendor claims, not yet verified. **Fit:** too slow for the per-keystroke chip, which needs under ~50ms, so it can't replace v1. It could serve as a debounced or on-submit second opinion server-side, or as a labeller that bootstraps v2's training data. **Before adopting:** run it as a third `QueryIntentClassifier` implementation against the logged override set, compare accuracy and latency with v1/v2, and accept that query text leaves the box (a privacy call for private-crawl corpora).

### Ask hotkey

| Key                       | Conflict                                                                                                                             | Verdict                                                  |
|---------------------------|--------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------------------|
| `Ctrl`+`J`            | Chrome's Downloads shortcut; the page can override it while it has focus. Notion uses Cmd/Ctrl+J for "Ask AI", so there's precedent. | **chosen** (Q3); verify in Firefox on Linux during phase 4 |
| `Ctrl`+`L`            | Focuses the address bar in every browser; keyboard-first users press it constantly.                                                  | avoid                                                    |
| `Ctrl`+`Q`            | **Quits Firefox on Linux.** If the page misses the key (focus in the address bar), you lose every window.                            | avoid                                                    |
| `/` then `?`        | None                                                                                                                                 | Always works as the fallback: `?` as the first character switches the omnibar to Ask |

## 8 · Shared app chrome (every OconEco app)

### Logo, top left

Always goes to the app's home (Q7, decided): the one control you press to escape should be predictable. The "I feel lucky" idea becomes "continue / next best", placed next to the logo, as an explicit **Resume** link ("Resume: Annexation concept, 2h ago"), and as the first item in the omnibar when it opens empty.

### Header bar

Logo · app name · breadcrumb (which replaces the duplicate page title) · omnibar (centred, wide) · notifications · profile menu. Height 44px.

### The frame: left menu and header (decided 2026-10-31)

The left menu and the header bar are one **frame** around the content: they do the same job (getting around the app), so they look like one thing.

- **One colour for both**, an L-shaped frame (corpusminder's CorpusMinder · Honey, · Antique gold, · Navy + amber, · Sand). Alternatively, **only the menu is coloured** and the header belongs to the page, light, with the logo stripe as its lower edge. **Never two different strong colours** for the menu and the header.
- The frame is set apart from the content by colour or a line. Everything else (panels, bands, tables) sits on the page colour.
- **No right-hand menu.** The right column of a page is an optional **details panel** (section 5 "Detail pages": facts, actions and lists about the open item, or an "on this page" list for a long document). It belongs to the page, can be closed or collapse below the main column, and is never the only way to reach a place.

### Sidebar command button, above the Focused/Complete toggle

A box-shaped **button** at the bottom of the sidebar, directly above the Focused/Complete toggle, with the placeholder text "Go to page or action…" and a `Ctrl K` hint. Its tooltip reads "Search for pages, actions and menu options (Ctrl+K)". Clicking it opens the omnibar frozen to **Command** mode, the same as pressing `Ctrl`+`K`.

- **Why there:** the Focused menu hides entries; this is the visible promise that anything hidden is one search away, placed where a missing entry is noticed.
- **A button, never a second input.** There is one omnibar (section 7). The sidebar control only opens it, so there is no second search engine to keep in sync.
- **Different words from the header omnibar.** The header is for content ("Search everything", `/`); the sidebar button is for places and actions. Never label a Command-mode trigger plain "Search".
- An app without a command palette builds one first (it reads the app's menu source of truth, as corpusminder's #875 registry does); the button ships with or after it.

### Navigation registry and the palette (2026-11-08, from the cross-app review in oconeco-ui#1)

Ctrl-K has to find everything the menu shows, by the words people type. fand-app's palette once found nothing for "refr" although "Materialize Refresh" was in its sidebar, because the sidebar and the palette were two hand-kept lists (fand-app#1661). The review (`nav-palette-review.md`, next to this file) found the same split in three other shapes. Rules 1 to 5 and 7 to 8 follow what fand-app and corpusminder already do. Rule 6, page actions, was decided on 2026-11-30 (see the decision log).

1. **One registry per app, and nothing else.** One list in code (a Kotlin object, as fand-app's `NavRegistry`) or a Flyway-seeded table (corpusminder's `nav_entries`). The sidebar and the palette endpoint are both generated from it. Not allowed: a second hand-written list (hard-coded sidebar links plus seeded palette rows), and a palette that scrapes the rendered sidebar HTML (SAMlytics and civicstrata today). Scraping keeps role parity, but it can carry only a label and a section, and it cannot list a page the sidebar leaves out.
2. **Entry fields.** `kind` (`page` or `action`), `path`, `label`, `section`, minimum role, `icon`, `description`, `keywords`, tier (Focused, Complete, or palette-only for a page linked elsewhere such as About), and an optional `paletteLabel` where two entries share a label ("Methodology (guide)"). The description is one line saying what you find there. Keywords are the words people actually type: verbs, nouns, abbreviations and old names ("refresh reload sync rebuild" for Materialize Refresh). A test fails on a blank description or keywords. Wire format of the palette endpoint: `{id, kind, path, label, description, keywords, section, icon}`; corpusminder maps `name`, `route` and `summary` onto `label`, `path` and `description`.
3. **Roles come from one viewer, in the registry.** The request builds one viewer (roles, admin "view as"); the sidebar and the palette both ask the registry for `visibleEntries(viewer)`. No `sec:authorize` on nav links. A link visible to a role must be a route that role may open (a test per role against the security config; SAMlytics shows four admin-only links to everyone today). The palette always searches the Complete set; tier only shapes the sidebar.
4. **Coverage is a test.** Every full-page `GET` route without a path variable is a registry entry or is on a commented allowlist ("sub-page linked from /x", "pre-auth page"). corpusminder's `NavEntryCoverageTest` is the reference. A second test checks that, per role, every sidebar link appears in the palette payload.
5. **Matching: every typed word must match, label beats keywords beats description.** Client-side, on the role-filtered payload, case-insensitive. Split the query on spaces; each word takes its best field: label (exact, then prefix, then word prefix, then substring), then keywords (word prefix, then substring), then description (same), then path; letters-in-order on the label is a last resort for words of 3 or more characters. A label hit always outranks a keyword hit, which outranks a description hit; a multi-word query that is the label's own words in order gets a bonus. Ties go in sidebar order; recent picks float up after scoring (corpusminder's D7). An empty query shows Resume, recent picks, then the registry in sidebar order grouped by section. fand-app's `score()` (`PaletteScoreTest`) is the reference and moves into the lib's `command-palette.js`, replacing its whole-query substring match. A fast test covers a prefix ("refr"), two word prefixes ("mat ref"), a label phrase ("full load") and one synonym from the keywords.
6. **Page actions: help me find, never execute (decided 2026-11-30, corpusminder#3408).** A *page action* is a named, button-level job trigger: Refresh All, Run check now, Full Load, Reindex, Suggest refactor, Import X, Export X. Each gets a registry entry with `kind=ACTION`: name, summary, keywords, parent page (`parentName`), `route`, `highlight` (the button's stable element id), minimum role, and an optional `requires` hint ("Select a node first"). The palette lists matches under an "Actions" heading after the screens, as "Suggest refactor — Concept Builder"; a blank-query browse lists screens only. Choosing one **opens the hosting page at `route?ocHighlight=<id>`**; the shared `highlight.js` then reveals and marks the page's menu entry (clicking the menu's `[data-oc-nav-complete]` control once if Focused hides it), scrolls to the button, focuses it and outlines it for about 5 s (static under reduced motion), or shows the `requires` hint as a toast when the button is not on screen. The palette never sends the POST or calls the page's handler, so the page keeps its cost tag and its Undo toast, and a stray Enter cannot start a long job. An action qualifies when its label is a verb phrase someone would search by and it runs a job or an export. Per-row actions, Save and Cancel, toggles and anything destructive (Delete, Clear, Purge, Abandon) never go in. The entry's minimum role is the stricter of the host page's and the button's own; the endpoint still decides on the POST, since palette visibility is convenience and never authorisation.
7. **Shared code, later.** Each app keeps its own registry until two apps have the same shape. What is shared now is the wire format (rule 2) and the matcher (rule 5), both in the lib. Extract the entry and viewer types and the coverage-test helper into `oconeco-ui-lib` only after SAMlytics and civicstrata have moved off scraping.
8. **Ctrl-K is registered through `keymap.js`** (section 4), never a private `keydown` listener (SAMlytics and civicstrata have one each).

### Profile menu, top right

Avatar initials + name. Items, in order: **Signed in as** (name, roles, sign-in provider), **Settings** (per app), **Keyboard shortcuts** (the `?` overlay), **Help** (the app's guide forum, already planned in the navigation epic), **About**, theme, **Log out**. fand-app moves its sidebar-bottom widget here.

### About

Visible to every signed-in user: app name, version, git commit, build time, deploy/start time, environment, plus links to the changelog and to Help. Spring's `BuildProperties`/`GitProperties` already provide most of it. fand-app's admin-only app-info page becomes the public version.

### Favicon

Every app has its own favicon, drawn so its tabs can be told apart at 16 px when tab labels are unreadable. Shape and colour both differ per app, in the app's palette colour: corpusminder a charcoal square with a white C over the tri-band, fand-app a green circle with an F, SAMlytics a teal hexagon with an S, civicstrata a blue shield with strata bars. Ship `static/favicon.svg` (primary), a multi-size `favicon.ico` fallback and a 180 px `apple-touch-icon.png`; link them from every layout including login and error pages; permit those paths in security (oconeco-ui#117).

### Footer

None on working pages (it costs vertical space, and few people want what footers hold). The version moves to About; a quiet version number at the bottom of the left menu is fine. Never give a footer its own colour or emphasis.

## 9 · Thymeleaf · HTMX · Kotlin practices

Modern models rarely get Thymeleaf syntax wrong any more, and the remaining syntax traps are already in corpusminder's CLAUDE.md. The bigger gains now are *structural* conventions, which make whole classes of bugs impossible:

### Structure

- **Templates get view models, never entities.** Controllers hand templates Kotlin data classes or projections. This removes the lazy-loading problem (CLAUDE.md's biggest template gotcha) instead of documenting it, and keeps templates free of null-chain logic.
- **Model-driven components:** `TableModel`, `FieldModel`, `PanelModel` built in Kotlin and rendered by one fragment each. Pages compose components rather than writing markup.
- **Page and fragments live in one file.** Each HTMX endpoint returns a named fragment of the page it belongs to (`"concepts/list :: rows"`), so the full render and the partial can't drift apart.
- **Use `htmx-spring-boot` everywhere** (fand-app already does): `@HxRequest` routing, `HtmxResponse` for out-of-band swaps and triggers, instead of hand-checking headers.
- Validation errors return 422 with the re-rendered fragment. One error convention across apps; HTMX 2's `responseHandling` config swaps 422s.
- **URLs forgive a trailing slash; the slash-free form is canonical.** Spring Framework 7 matches paths exactly, so every app registers `UrlHandlerFilter.trailingSlashHandler("/**").redirect(PERMANENT_REDIRECT)` ahead of Spring Security (`TrailingSlashConfig`). It answers `/x/` with a 308 to `/x`, keeping the query. Use a redirect, never an in-place rewrite, so the security layer and the handlers always see the same path. No route ends in `/`.

### HTMX and JS

- **Upgrade to HTMX 2** before building the component layer, and vendor it (no runtime CDN). Main breaking changes: the `hx-on` syntax, DELETE parameters moving to the query string, and extensions shipped separately.
- **All JS initialises in `htmx.onLoad(el => …)`**, scoped to the swapped element, never only on `DOMContentLoaded`. That makes swapped content work and makes `hx-boost` safe to turn on later for faster navigation.
- No inline scripts: move the ~40 page scripts into modules. That also allows a strict Content-Security-Policy later.
- Server-to-client events via the `HX-Trigger` header (`entitySaved`, `toast`), not ad hoc JS calls.
- Focus management after a swap: `autofocus` on the intended element (HTMX honours it), plus `aria-live` for status text.
- `hx-indicator` on the region that's loading, not a page-wide spinner; `hx-disabled-elt` on submit buttons.
- Click feedback is global (decided 2026-12-08, oconeco-ui#189): the layout loads `oconeco/js/click-feedback.js` and `oconeco/css/click-feedback.css`, giving every same-origin link click, form submit and htmx request a top progress bar and a busy state after 150 ms. Do not add per-link spinners; opt out with `data-no-progress`.

### Guardrails that pay for themselves

- A `/admin/ui-kit` page in each app that renders every component in every state (the state pill included: on, off, busy, destructive-confirm). It's the reference workers copy from, and a render test of it catches broken fragments.
- A cheap lint in CI (grep-based): flags raw `<table>` outside `ui/table`, `hx-confirm`, inline `<script>`, `p-6` in templates, a direct `addEventListener('keydown'` outside `keymap.js`, and CDN script tags.
- Keyboard flows get a Playwright test per component (table cursor, inline edit, undo), so P4 doesn't regress quietly.

## 10 · How this becomes guidance, and the rollout

### Where the guidance lives

- **A user-level skill, `oconeco-web-ui`**, loaded by every worker in every OconEco app. Its source is this repo's `skill/SKILL.md`; `~/.claude/skills/oconeco-web-ui` is a copy refreshed by git hooks, since swarm containers can't follow a symlink out of `~/.claude` (2026-10-15). It replaces `index-list-pages`, which currently says "write Bootstrap markup" and is wrong for the Tailwind apps. It holds the principles, the component contracts and the keymap, but not the markup.
- **The ui-kit page in each repo** is the markup reference. The skill points at it.
- **Each repo's CLAUDE.md** keeps two lines: "UI work follows the oconeco-web-ui skill (source: the oconeco-ui repo); reference page /admin/ui-kit."
- **This repo (oconeco-ui)** holds the policy, `app-palettes.md` and the skill, and is the intended home of the phase 5 shared library. Discussion happens in corpusminder (OconEco › IT/Apps forum); only decisions land here.
- **Shared code** (keymap, omnibar, hover card, autosave and undo client, fragments) starts inside corpusminder. After fand-app adopts it, it's extracted into a small Gradle library jar with templates under `templates/oconeco/` and assets under `static/oconeco/`; Spring serves both from the classpath (Q2, decided).
- **All five apps converge on Tailwind 4** (Q1, decided; the version was fixed at v4 on 2026-11-05, see [`tailwind-4.md`](tailwind-4.md)). corpusminder and fand-app are the prototypes, but they are not exempt: when building the shared layer, challenge any implementation in any app that smells (duplicated markup, inline scripts, entity-to-template, ad hoc key handlers) rather than porting it as-is.

### Rollout, corpusminder first; each phase is an epic of small worker-sized pieces

| Phase             | What lands                                                                                                                                                 | You'll notice                                             |
|-------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------|
| 0 · Decide        | Decisions recorded (section 11) → skill v1 written, ui-kit page skeleton                                                                                                | Nothing yet                                               |
| 1 · Foundations   | HTMX 2 + vendored libraries · colour tokens · keymap registry + `?` overlay (the Ctrl+1–4 collision itself is fixed earlier, by #1059) · header/profile/About chrome · single page title | Every page: consistent header, About, shortcut help       |
| 2 · Tables        | `TableModel` + `ui/table` · `user_view_prefs` · hover cards · migrate the 10 busiest list pages, then the rest                                             | Tables behave the same everywhere; preferences follow you |
| 3 · Edit in place | `ui/field` · PATCH-field endpoints · autosave · change ledger + undo/redo + History panel                                                                  | Edit pages become optional; Ctrl+Z works                  |
| 4 · Omnibar       | Three modes, rule-based classifier, Ask side panel, Resume item; later the learned classifier                                                              | One place to go for everything                            |
| 5 · Spread        | Extract the library; fand-app adopts it fully; SAMlytics, civicstrata and spring-search-tempo move from Bootstrap straight to Tailwind 4 and adopt it (Q1), each starting with a code-smell review | The apps feel like one family                             |

## 11 · Decisions (all twelve answered 2026-10-07)

| # | Question | Decision |
|---|----------|----------|
| Q1 | How far do the apps converge? | **All five apps move to Tailwind** (v4, decided 2026-11-05) and share the component layer. corpusminder and fand-app are the prototypes; challenge any app's implementation that smells instead of porting it. |
| Q2 | Shared code: library jar or copy-in? | Build inside corpusminder first; extract a Gradle library once comfortable (after fand-app adopts it). |
| Q3 | Ask (LLM/agent) hotkey | `Ctrl`+`J`. Fallback: `/` then `?` as the first character. |
| Q4 | What does `/` do? | **Always the omnibar** (auto mode). Page-specific search moves to `Ctrl`+`/`. `?` outside inputs opens the shortcut list; `?` as the first character in the omnibar switches to Ask; `Ctrl`+`J` opens the omnibar frozen in Ask. |
| Q5 | Leave Ctrl+F to the browser? | Yes. |
| Q6 | Several search engines: merged or side by side? | **Side-by-side narrow compare**, opened from the table's search bar: one narrow column per engine (rank, primary field, snippet), items unique to one engine highlighted. Built first because it's easiest and serves comparing and contrasting. |
| Q7 | Logo: home or "I feel lucky"? | Always home. "I feel lucky" becomes an explicit continue / next-best **Resume** link beside the logo and as the omnibar's first item. |
| Q8 | Undo scope | As recommended: field edits, soft deletes, bulk actions; per user; last 50 (retention since 2026-10-15: the larger of the last 50 groups or 24 hours); server-side ledger. |
| Q9 | Autosave feedback | As recommended: quiet per-field "saved ✓"; toasts only for deletes and bulk actions. |
| Q10 | Accent and dark mode | Whatever is easiest: amber for corpusminder (*accent part superseded 2026-10-15: one accent per theme, see the decision log*). **Dark mode and themes are wanted later**, so tokens are CSS variables switched by `data-theme` from day one and literal colour classes are linted out (section 3). |
| Q11 | Mobile | As recommended: dedicated mobile views later; desktop pages only need to not break on a phone. |
| Q12 | "JEV" | A new fast, cheap classification model from TypeSafe AI. Evaluate it as one `QueryIntentClassifier` implementation; not for the per-keystroke chip (section 7). |

## 12 · Decision log

| Date | Question | Decision | By |
|------|----------|----------|----|
| 2026-10-07 | Shortcut profiles | Remappable registry, profile suggested from browser + OS (Firefox on Linux uses Alt+1–8 for tabs; Chrome uses Ctrl+1–8). Accepted as part of section 4. | Sean |
| 2026-10-07 | Q1–Q12 | As recorded in section 11. | Sean |
| 2026-10-07 | Shortcut collision bug | Remove corpusminder's Ctrl+1–4 / Alt+F/C/T search-field shortcuts now (issue #1059), ahead of the registry. | Sean |
| 2026-10-07 | JEV | Shelved: hosted-only. A future learned classifier is built and tuned locally, behind `QueryIntentClassifier`. | Sean |
| 2026-10-07 | Guidance home | User-level skill `oconeco-web-ui` written (replaces `index-list-pages`); repo CLAUDE.md points at it. | Sean |
| 2026-10-08 | Sidebar command button | A Command-mode omnibar button at the sidebar bottom, above the Focused/Complete toggle, in every app (section 8). A button that opens the one omnibar, not a second input. Apps without a palette (SAMlytics, civicstrata) build one first. | Sean |
| 2026-10-08 | Saved view preferences | Each save replaces the whole view (blank = app default, last save wins); saved preferences are read only on a fresh load, never gap-filled into a request that carries table parameters, so tabs stay independent (P7, section 5). | Sean |
| 2026-10-14 | Phase 3 undo data | New small `edit_event` ledger, as section 6 recommends; the existing trigger audit table stays admin-only and isn't reused. Epic #1324. | Sean |
| 2026-10-14 | Phase 3 save URL | Keep `PATCH /x/{id}/field/{field}` (already used by forums, collections, topics, content); the `/fields` map is dropped. | Sean |
| 2026-10-14 | Phase 3 pilot | Forum detail first; #1234's stopgap undo toast moves onto the ledger. | Sean |
| 2026-10-14 | Page size | Default 20; 10/20/50/100/200 for everyone; POWER_USER+ also 500/1000; server-side role clamp (issue #1329). | Sean |
| 2026-10-15 | Guidance home | Policy and skill move to a new `oconeco-ui` repo; the skill becomes versioned (git hooks copy it into `~/.claude/skills`). corpusminder keeps a pointer stub and its own per-page docs. | Sean |
| 2026-10-15 | App colours and shared layout | Coloured left menu + lightly tinted main area in each app's family; corpusminder Charcoal + green/blue/gold tri-band (default of five themes, PR #1356), fand-app green, civicstrata blue, SAMlytics teal + dark grey menu. Details in `app-palettes.md`. | Sean |
| 2026-10-15 | spring-search-tempo colour | Slate / indigo (dark slate menu, faint indigo tint): neutral tool look, outside the four logo colours already taken. Theme rides with its Tailwind move (spring-search-tempo#176/#178). | Sean |
| 2026-10-15 | Header height | 44px confirmed for every app (the canvas mockups used 52px); weight comes from the colour band, not height. | Sean |
| 2026-10-15 | Accent | One accent per theme (its `--accent`), not one fixed per app; the old corpusminder-amber / fand-blue rule is retired. Matches the five corpusminder themes in PR #1356. | Sean |
| 2026-10-15 | Undo retention | Per user, keep the larger of the last 50 groups or the last 24 hours; nightly purge of the rest (issue #1326). The History panel shows only retained edits. | Sean |
| 2026-10-17 | Dark app-colour menus now | fand-app, civicstrata, SAMlytics get a dark left menu in their own colour (SAMlytics teal, replacing dark grey), ahead of the Tailwind move for the Bootstrap apps. Starting colours in `app-palettes.md`. | Sean |
| 2026-10-21 | Sub-tables | Lists inside a detail page are real tables: default 10 rows, scroll inside the panel, pager, sortable headers, search-as-you-type, prefixed URL params (`@Qualifier` Pageable), optional alternate views; row click selects, ↗ opens (superseded 2026-11-28, #107: the label links and the leading glyph expands); pipeline-status glyphs empty when not run (section 5). | Sean |
| 2026-10-22 | Detail pages | Header panel (band + title + one fact grid), wide main column + narrow rail, optional `?layout=triage` for list members, band-header panels, one-line empty sections, action rows with cost tags, accent links with ↗ open, inline errors (section 5 "Detail pages"; from the question R1–R9 and corpus L1–L5 rounds, PRs #1476/#1492). | Sean |
| 2026-10-22 | Trailing slashes | Every app 308-redirects `/x/` to `/x` (query kept) with `UrlHandlerFilter` ahead of Spring Security; slash-free is canonical, never an in-place rewrite (section 9). | Sean |
| 2026-10-29 | Detail-page fragments | `ui/panel`, `ui/empty`, `ui/button` and `ui/composer` are built (corpusminder #1523, now in `oconeco-ui-lib`); detail pages call them instead of copying markup from #1476/#1492 (section 5 "Detail pages"). | Sean |
| 2026-10-31 | Panel title slot | `oconeco/panel :: panelx(id, title, titleAside, headerRight, bodyClass, body)` adds controls right after the title (status badge, view toggle, a growing search box); `panel(...)` is unchanged and equals `panelx` with `titleAside=null`. Lets corpusminder #1728 move its last two hand-built bands. | Sean (H1) |
| 2026-10-31 | Frame, footer, right column, gold | The left menu and header are one frame: one colour, or only the menu coloured, never two strong colours. No footer emphasis (quiet version in the menu is fine). No right-hand menu; the right column is an optional details panel. Gold is mid-tone with dark text or a highlight only, never text on a light page; every pair reaches 4.5:1 (sections 3 and 8; corpusminder PR #1785 themes; shared themes in #7). | Sean (L3) |
| 2026-11-05 | Tailwind 4 is the standard | Every OconEco app uses Tailwind CSS v4: config in CSS (`@theme inline` over the existing tokens, `@source` for `oconeco-ui-lib`), no `tailwind.config.js`, `@tailwindcss/cli`. SAMlytics, civicstrata and spring-search-tempo migrate from Bootstrap **straight to v4**, with the default palette removed (`--color-*: initial`) from day one; corpusminder upgrades in place first (codemod + before/after ui-kit screenshots), then fand-app (with daisyUI 5). The shared themes (#7) ship as a CSS file apps `@import`. Details and checklist: `docs/tailwind-4.md`. From the 2026-11-01 review (PR #9, F5). | Sean |
| 2026-11-07 | Collapsible, resizable panels | Every `oconeco/panel` collapses; height resize is opt-in via `bodyClass` (`resize-y overflow-auto`), expected on side-column panels. State is per user and server-side (`PanelState`, `panelStates`, `oconeco-panel-prefs-url`), never localStorage. Side-column width resize goes on the backlog. | Sean (Q3) |
| 2026-11-08 | Display taxonomy: exploratory border | The dashed "exploratory" border (`oc-standing-exploratory`, `panel :: panelcue`) is an **opt-in shared convention** across apps (oconeco-ui#4, PR #22, option A). Opt-in: an app uses it only where it has a real official-versus-exploratory distinction (fand-app now; SAMlytics candidates next). Unmarked panels count as official. An app without that distinction pays nothing: no class, no chip, no cost. Origin and audience stay app-driven. Look and mechanics: `display-taxonomy.md`. | Sean |
| 2026-11-08 | Navigation registry and Ctrl-K palette | One registry per app feeds the menu and the palette; entries carry description and keywords; palette matching is per-word prefix/substring across label, keywords and description, label first; coverage and role-parity are tests (section 8). Rules 1-5 and 7-8 record what fand-app and corpusminder already do. **Rule 6 (page actions in the palette: open the hosting page with the button focused, never run it from Ctrl-K) is proposed, not decided** (oconeco-ui#1). | Claude (proposed), awaiting Sean |
| 2026-11-12 | Every card is a panel | Supersedes the 2026-11-07 opt-in resize. Every bordered, titled card (main column included) is an `oconeco/panel`, so it collapses; height resize is on by default with a commented opt-out for content that cannot grow; panels never resize width, multi-column layouts get a per-user column splitter at `lg`+ (not built yet). Hand-built cards are a lint ratchet. Prompted by corpusminder's forum page, whose main cards were hand-built and did not collapse (#2343; sweep #2347). | Sean |
| 2026-11-30 | Page actions in the palette (rule 6) | Decided: "help me find, not help me execute". `kind=ACTION` registry entries list under "Actions" with their parent page; Enter opens `route?ocHighlight=<id>` and `highlight.js` reveals the menu entry and outlines the button for ~5 s, or toasts the `requires` hint. The palette never runs an action (corpusminder#3395, #3408). | Sean |
| 2026-12-01 | Widget keys vs shortcuts (section 4) | A raw keydown listener that only handles one control's own keys is allowed with a same-line `// keymap-exempt: <why>` marker and is not counted by the lint; page shortcuts still go through `keymap.js` (Escape via `pushLayer`). Prompted by corpusminder#3424, whose lint count (21) mixed both kinds. | Sean |
| 2026-11-08 | Dark menus: active-item stripe | Keep the dark menu backgrounds as listed in `app-palettes.md`; the active item gets a 3 to 4px left-edge stripe in the app's true logo colour via `--menu-active-edge` (PR #9 finding F2, option b; oconeco-ui#52). Gold stays a highlight only. | Sean |
| 2026-11-08 | Colour meanings: precedence (PR #9, F3) | When a colour means several things the order is app frame identity › action accent › status › category; a lower meaning must stay distinguishable (status 3:1 on the page tint, distinct from frame/accent/category). Tried as a rule plus a data-driven test (`tests/colour/palettes.json`); change the order or thresholds there. Provisional per-app hex values until themes.css (#7) lands. oconeco-ui#53. | Sean |
| 2026-11-08 | Brand colours and fonts (F1) | One official source, `brand/brand.css`, with the four values closest to the logo (green `#5AAC1F`, blue `#02589F`, teal `#4CBABD`, gold `#FCB806`) and both font stacks documented; drifted values listed in `app-palettes.md` (oconeco-ui#51, PR #9 F1). Importing it into the site and apps is a follow-up; no app changes rendered colours yet. | Sean |
| 2026-11-17 | Column splitter built | `oconeco/split :: handle` + `split.js`, saved as `PanelState.widthPct` through the existing panel prefs endpoint (no new endpoint, no localStorage). Large screens only; 30–80% by default; arrow keys listen on the focused handle itself (keymap.js's widget exemption), never the document. First user: corpusminder's forum page (Discussion vs right rail). | Sean |
| 2026-11-19 | Full tables, one-line rows | Every table is full by default (simple list = coded opt-out with a reason, lint ratchet); fixed layout; collapsed rows are one line with "…" and hover cards; the leading type glyph is the only link (replaces the trailing ↗; reversed 2026-11-28: the label is now the link, #107); a click elsewhere expands to 3–5 lines, one row at a time; row actions are glyphs with hover cards; badges never wrap; dates relative up to one month, then `yyyy-MM-dd`, with a fading-green freshness scale (fast or slow per table), never red. Every option ships with a browser spec, run on PRs touching lib JS/templates and nightly. Q5–Q10 (column reorder/resize, simple toggle, destructive glyphs, verdict vs boost/bury, long-text click, selection annotation) open, recommended answers applied. Also: long text (hover card ~a paragraph, overlay from the expanded row), one full-width snippet line for search results, header help, near-constant columns become filters, future dates and deadline urgency, per-row edits on the row, workspace rows load the details panel, banded labels in fact grids, main/rail 2/3 : 1/3. From corpusminder's Discussion table and SAMlytics' watchlist workspace (section 5). | Sean (Q1–Q4); Q5–Q10 pending |
| 2026-11-19 | Table follow-ups | Q8: row widgets are the verdict, boost/bury goes on text. Q9: row click expands; the overlay opens from the expanded row. Q10: Boost · Bury · Note on hand-selected text and on search highlights, one signal with the source recorded (design issue first). Deadlines: future green, past brown with "closed", never blue or red (purple fallback). Density yields to importance only for named exceptions; the snippet line is the one known case. | Sean |
| 2026-11-24 | State pill is its own toggle | A two-state value (Status, Routing opt-in) is one `<button aria-pressed>` badge that flips on click, never a pill plus a separate Enable/Disable link; htmx swaps the pill; confirm only for destructive flips, via the shared native `<dialog>`, never `hx-confirm`. Table rule 12 in the skill; markup and states on each app's `/admin/ui-kit` (oconeco-ui#77, from the operator's note on corpusminder `/admin/api-clients`; first adopter corpusminder-spring#2710). | Sean |
| 2026-11-09 | Column ordering | Viewers reorder columns, not just show/hide them: `cols=` (and saved view prefs) order is the column order, pinned columns stay first, move up/down buttons plus Alt+↑/↓ in the chooser, "Reset to default" sends `cols=_default` (resolves to the default columns, and Save after Reset clears the saved columns). No drag-and-drop, no width resize. Closes the "column reorder" half of Q5 (oconeco-ui#66). | Sean |
| 2026-11-28 | Mobile-safe baseline | Eight rules under P1 define "doesn't break on a phone" (viewport meta, no sideways page scroll, drawer nav below `lg`, scrolling tables with sticky first column, 44px touch targets and no hover-only actions, 16px inputs, dialogs within `100dvh`, detail panel stacks). Checked by a shared Playwright script at 390×844 and 768×1024 (`tests/mobile`), not just a checklist. Dedicated mobile views stay later (Q11). Rules approved as proposed in oconeco-ui#74. | Sean |
| 2026-11-28 | Tree tables | A hierarchy is `oconeco/table` in tree mode (`TableModelBuilder.tree`), not a separate sparse tree widget: same columns, first cell indented with a ▸/▾ toggle, client-side collapse, ←/→ keys (ARIA treegrid), sorting and paging off with a note, filters keep a match's ancestors. Lazy subtrees deferred (oconeco-ui#106). | Sean |
| 2026-11-28 | Row glyph expands, label links, no chevron column | The expand-chevron column is gone from expandable tables: the leading type glyph is now the expand button (`aria-expanded`, `aria-controls` when there is a detail row), the label is the row's one link to the detail page (reverses the 2026-11-19 "leading glyph = the only link"), and an open row shows a left accent border and raised background. Row-whitespace click, `e`/F2, Enter (opens the label link) and Esc are unchanged. Asked by Sean on 2026-11-28 from corpusminder's forums list (oconeco-ui#107). | Sean |
| 2026-11-28 | Table item count | Every standard table shows the filtered item count at the bottom always, "0 items" included (the bar no longer hides on an empty result). The top bar shows it too when there is room: by default on `xl` (1280px) and wider for tables with 6+ body-content columns (data columns, not select/expand/actions), forced on or off per page by `TableModel.showTopCount`; below the threshold the top bar keeps Previous/Next and drops only the count text. Responsive Tailwind classes, no JS. `oconeco/mini-table` keeps its header-band row count. Hand-written app tables follow after the pin bump (oconeco-ui#102). | Sean |
| 2026-11-28 | Long-running job status shows verifiable progress | Every polled job fragment shows n of N (pct%) with a bar, succeeded/failed/skipped, stage, elapsed, rate, ETA, "last checked", a stall warning after a quiet interval, and on finish duration, outcome counts, error summary and a results link; polls about every 5 s and stops at terminal states. Shared fragment `oconeco/job-progress` + `JobProgress` view model (oconeco-ui#72, from SAMlytics#713). | Sean |
| 2026-11-29 | Favicons | One distinct favicon per app (shape + palette colour: corpusminder square + tri-band, fand-app circle, SAMlytics hexagon, civicstrata shield), linked from every layout and the login page. No dev/test variant for now; tweak later if needed (oconeco-ui#117). | Sean |
| 2026-12-01 | Omnibar → Heuresis dialog, build step 1 | The omnibar becomes a floating, non-modal, draggable and resizable tabbed dialog (working title Heuresis), opt-in per app with the `heuresis` feature word. Step 1: tabs All, Pages & Actions and Ask over today's endpoints; the header input is a launcher only; All never switches to Ask by itself; `Ctrl`+`K` reopens the last tab; `Alt`+`←`/`→` switch tabs and `Tab` moves focus; position, size and last tab saved per user as `PanelState` fields. Section 7 rewritten (answers Q1–Q6 in `docs/proposals/2026-11-30-omnibar-tabs.md`). | Sean |
| 2026-12-01 | Heuresis build step 2: Content and Records tabs | Content = Search mode frozen (omnibar search endpoint, `#`, `Ctrl`+`Shift`+`F`); Records = Command frozen showing record rows only (entity endpoint, `g f`/`t`/`q`/`a`/`c`). Each needs its feature word. The Web tab and the Method checkbox are left for a later step (step 2b). | Sean |
| 2026-12-05 | Heuresis build step 2b: Web tab | Web = Search frozen with `web: true` (same endpoint, notice and source-site rows as the Web toggle), between Records and Ask, needs `search`; `Alt`+`←`/`→` and `Ctrl`+`K` include it. The Method checkbox "Meaning, not just words" is not built: the omnibar search endpoint has no semantic field (decision-needed filed). | Sean |
| 2026-12-04 | Empty cards and Basic/Advanced view | (1) An empty panel starts collapsed (`defaultOpen=false`); the viewer's saved open/closed state always wins, both ways. (2) Detail pages get a Basic/Advanced toggle (`oconeco/view-mode`, key `v`); advanced panels are hidden in Basic with a muted "Advanced view: N items" line when they hold data; saved per user per page type, default Basic (issue #142 D1-D3, recommendations taken). | Sean |
| 2026-12-07 | Visibility glyph for tables | Private/public shown as a compact glyph, not a word: lock in the new purple token `--vis-private` for private, globe in plain ink for public; each has a title, aria-label and sr-only word; unknown states fall back to their muted raw name; more states are one line. Shared fragment `oconeco/visibility` + `Cell.visibility` (oconeco-ui#166, first user corpusminder-spring#3184). | Sean |
| 2026-12-07 | Word cloud sizing | Compact chip clouds use 3 tiers by rank (thirds by rank, not count value; ties share a tier): sizes 12/15/19 px (`tiers` option, `tiers: false` opts out), and within each tier bottom third muted ink, middle regular, top third semibold. Full-size cloud keeps the continuous scale. Muted token instead of 50% opacity (contrast); sizes raised from 9-10 px (readable floor). Replaces the earlier "top at least 1.8x bottom" rule. `showCount` is opt-in. | Sean |
| 2026-12-07 | Table dates compact; muted empties | Table dates use the compact form (`2 mo`, `10-01`; `yyyy-MM-dd` for earlier years) with the full date and time in the hover, replacing "relative up to a month, then `yyyy-MM-dd`". Empty (`—`) and zero cells render muted (~25% opacity). Same pass (oconeco-ui#176): row hover is an accent tint, column `title` is a header hover card, and a table with no expand mode draws no generic expand glyph. | Sean |
| 2026-12-08 | Table row states: hover vs selected; chevron expand cue | Two strengths, two theme tokens: `--row-hover` is a light tint under the pointer; `--row-selected` is a clearly heavier tint plus a 3px accent bar on the left, for the keyboard-cursor row and the row last clicked or expanded (one per table, kept after focus leaves); hovering the selected row keeps the selected look. The expand cue before a row label is a small muted chevron (`▸`, ~60% opacity until row hover, quarter turn when open), never the diagonal `↗` icon; a table or row that sets its own entity icon keeps that icon. Builds on oconeco-ui#176 (row hover). Issue oconeco-ui#178. | Sean |
| 2026-12-08 | Glyph cells and stacked dates | Categorical columns with about 10 or fewer values use a glyph cell (icon + theme token + hover card, never `title=`) instead of a text badge; content type has a shared map and `--type-*` tokens in every theme. Dates default to a stacked two-line cell where row height allows, single-line compact otherwise (oconeco-ui#179). | Sean |
| 2026-12-07 | Panels, hover cards, Show all, detail pages | (1) Resizing a panel resizes its table/list: content fills the body and scrolls inside it with a sticky header; never blank space or clipped content. (2) A click anywhere on the panel's header band folds it, not just the chevron; controls in the band keep their own click. (3) Every panel title has a hover card saying what the card is for (new `help` argument); explanation lines above cards move into it. (4) Tooltips are always `oconeco/hover-card` popovers, never `title=`. (5) "Show all" and its overlay are retired: the expanded row shows the full content, and a row with nothing more to show has no expand; `o` opens the detail page. (6) Every column sorts unless its header hover card says why. (7) Detail pages use the full width for the fact grid (2–4 pairs per row, no coloured box), Delete is a quiet last action in the header band, every button is `oconeco/button`. From Sean's review of corpusminder `/forums/1052` and `/content/373450`. | Sean |
| 2026-12-08 | Click feedback is global | Kdeyoga clicks often take seconds and the operator could not tell whether the app had seen a click (oconeco-ui#189). The lib now shows a top progress bar and a busy state on every link, form and htmx request after 150 ms; opt out with `data-no-progress`. Added to this policy by the 2026-12-10 guidance review (oconeco-ui#198); it was already in the skill and `oconeco-ui-lib.md`. | Sean |
| 2026-12-09 | Filters apply on change | Filter controls apply as they change: select, checkbox, radio and date at once, text 300 ms after the last keystroke or on Enter, with no "Filter" button (a `<noscript>` Apply remains). Shared fragment `oconeco/filters :: panel` + `filters.js`: an htmx GET into the table's in-place target, URL pushed, page back to 1, sort/cols/size kept from the URL; the panel is collapsed unless a filter is active, the band shows "Filters (n)", and a real Clear filters button shows only while one is active. Reported on fand-app `/desk` (Stage All to 0 did nothing until a button that did not look clickable was clicked); oconeco-ui#191. | Sean |
| 2026-12-10 | Region borders are real borders (theme tokens) | The written P3 rule (region borders ≥ 3:1) was contradicted by the shared tokens: `--line`, the colour every bare `border` resolves to, measured 1.2:1 on the page in 8 of 9 themes, which is why every app looked washed out. `--line` is now the region border (≥ 3:1 on page and panel, all 9 themes); the old faint line became a new `--hairline` (≥ 1.5:1) used only through `divide-hairline` / `border-hairline` for table row dividers; `--band` steps ≥ 1.15:1 from page and panel; `--surface-2` ≥ 1.06:1 from the panel (it cannot step 1.15: it sits between page and white). New rule under P3: never lighten borders, labels or fills below the token values. A CI test in the `colour` job fails any theme that drops below. Chosen over adding a second region token so apps pick it up with the library bump and no template edits (oconeco-ui#207). | Sean |
| 2026-12-09 | Guidance review C2–C8, G1, G2, X1, X2: recommendations accepted | All ten open questions from `docs/proposals/2026-12-10-guidance-review.md` (oconeco-ui#198) accepted as recommended (oconeco-ui#213). C2: no drag reorder or edge resize, move buttons only; Q5–Q7 closed. C3: icon-only glyphs use the hover card, never `title=`; `oconeco/visibility` switched. C4: `x` selects, `e`/F2 expands, Space unbound. C5: future dates compact, `in 3 d`. C6: padding steps gain 6px; P2 points at the type scale. C8: an index table is not a card and has no panel wrapper. G1: new settings-page rule (one panel per group, autosave per setting, Save only for dependent fields). G2: `user_view_prefs` for table view state, `PanelState` for layout state. X1: Alt+←/→ accepted while the Heuresis dialog is open. X2: the pre-Heuresis omnibar text retires once corpusminder and fand-app both use Heuresis. | Sean |
