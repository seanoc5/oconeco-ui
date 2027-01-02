# oconeco-ui-lib

The shared OconEco UI library: Thymeleaf fragments, client JS and a small Kotlin table/keymap
kit that every OconEco app uses from one copy. It lives in `oconeco-ui-lib/` in this repo.
It started as a Gradle subproject inside corpusminder-spring (#1363) and moved here in epic
seanoc5/corpusminder-spring#1339 phase 5, with its git history.

## What's in it

| Area | Library | Stays in each app |
|---|---|---|
| Table kit | `com.oconeco.ui.table.*` (`TableModel`, `MiniTableModel`, `PageSizePolicy`, `HoverCardMeta`, `Cell`, `TreeRows`), fragments `templates/oconeco/{table,mini-table,column-chooser,view-prefs-toolbar,entity-icons}.html`, JS `static/oconeco/js/{column-chooser,view-prefs-toolbar,table-expand,table-tree,row-detail-toggle,bulk-select-kit}.js` | page-specific table JS, the app's own persistence for saved view prefs |
| Building blocks | fragments `templates/oconeco/{panel,split,empty,button,composer,view-mode}.html`, JS `static/oconeco/js/{panel,split,view-mode}.js`, `com.oconeco.ui.panel.{PanelState,PanelStateUpdate,PanelStatesAdvice}` | storing panel state per user (open, height, splitter width) behind its prefs endpoint |
| Menu active edge | CSS `static/oconeco/css/menu-active-edge.css` (token `--menu-active-edge`; see `app-palettes.md`) | the per-app token value and the menu markup |
| Display taxonomy | CSS `static/oconeco/css/display-taxonomy.css`, fragments `templates/oconeco/{taxonomy,display-mode}.html` (and `panel :: panelcue`), JS `static/oconeco/js/display-mode.js`; see `display-taxonomy.md` | the server-side resolvers and the stored preference |
| View prefs | `com.oconeco.ui.viewprefs.SavedViewPrefs` (interface), `ViewPrefsDefaults` | the app's own view-prefs table and service |
| Keymap | `com.oconeco.ui.keymap.*` (`KeymapAction`, `KeymapCatalog`, `KeymapProfile`, `KeymapReservedCombos`), JS `static/oconeco/js/keymap.js` | the app's own action list |
| Omnibar | JS `static/oconeco/js/command-palette.js`; see "Omnibar opt-in modes" below | the command registry (routes and labels), the omnibar markup, the Search / Ask / record endpoints it opts into |
| Themes | CSS `static/oconeco/css/themes.css`, Kotlin `com.oconeco.ui.theme.{OconEcoTheme,OconEcoThemes}`, fragment `templates/oconeco/theme-picker.html`; see "Themes" below | the app's default theme, the hidden list, the saved choice in its own `user_settings`, the POST endpoint |
| Components, opt-in (#394) | CSS `static/oconeco/css/components.css`: `.btn-primary`, `.btn-secondary`, `.btn-quiet`, `.btn-danger`, `.btn-kbd-hint`, `.badge` and `.badge-ok`, `.badge-warn`, `.badge-bad`, `.badge-accent`, `.ui-input`, `.ui-select`, `.empty-state`, theme tokens only. **Opt-in**: no library template or stylesheet loads it, so an app that already styles these classes (CorpusMinder, CivicStrata, fand-app) is unchanged. Its rules are in `@layer components` (the file starts with `@layer theme, base, components, utilities;`), so Tailwind 4 utilities such as `px-1` and `text-xs` beat them whichever file loads first and the library's small buttons stay small; load it with `<link rel="stylesheet" th:href="@{/oconeco/css/components.css}">` after `themes.css`. **Limit**: CSS that is not in a layer beats this file, including the app's own unlayered rules and Tailwind 3's reset and utilities, so an app on Tailwind 3 may lose button padding and backgrounds to the reset. `tests/colour/components.test.mjs` (CI `colour` job) fails if a class the templates or Kotlin helpers emit is missing, and checks text 4.5:1, borders and focus ring 3:1, 24px targets in every theme | an app with its own styles leaves the link out; Tailwind utilities (`text-xs`, `w-full`) still come from the app |
| Source label (#127) | fragment `templates/oconeco/source-label.html` (`sourceLabel(source, from, off)`), CSS `static/oconeco/css/source-label.css`; see "Source label" below | which setting is inherited, the `from` text, the override / revert buttons |
| Cause-first differences (#145) | fragment `templates/oconeco/cause.html` (`classChip(cls)`, `shareBar(share, cls)`, `coverage(explained, unexplained)`), CSS `static/oconeco/css/cause.css`; see "Cause pieces" below | ranking, shares, samples, the unexplained remainder, the three drill-down pages and the CSV |
| Record kinds (#234) | `com.oconeco.ui.kind.RecordKinds`, `Cell.recordKind(...)`, fragment `templates/oconeco/type-chip.html` (`chip`, `bare`), CSS `static/oconeco/css/type-chip.css`, JS `static/oconeco/js/type-chip.js`, tokens `--kind-*` in `themes.css`; see "Record kinds" below | the mapping from the app's own `type` keys to a kind, the two tags in the layout |
| GitHub ref (#385) | `Cell.githubRef(number, kind, slug, fullRef, href)`, CSS `static/oconeco/css/gh-ref.css` (load after `themes.css`); PR = `pdocs#72`, issue = `pdocs#iss-72` (`iss-72` with no slug), only http(s) or `/path` hrefs link, full `owner/repo#N` in a hover card and `sr-only` text | the slug and full ref per row |
| Hover card | fragment `templates/oconeco/hover-card.html`, JS `static/oconeco/js/hover-card.js` | the data at each call site |
| Empty and notice (#130) | fragment `templates/oconeco/empty.html`: `empty(...)` for a section with nothing in it, `notice(tone, message, actionLabel, actionHref, actionHxGet, actionHxTarget)` for one that is broken (`error`, role alert) or blocked (`warn`, role status); see the fragment comment | the message wording, the one action, and the region URL for Retry |
| Job progress (#72) | `com.oconeco.ui.job.{JobProgress,JobProgressState}`, fragment `templates/oconeco/job-progress.html` (`jobProgress(id, job)`); see policy section 5 "Long-running job status" | the job record (counts, `lastProgressAt`, error text), the poll endpoint, the results link |
| Toasts | JS `static/oconeco/js/{toast,undo-toast,job-toast}.js` | the response-header helper |
| Working indicator (#204) | fragment `templates/oconeco/working.html` (`indicator(id)`), JS `static/oconeco/js/working.js`, CSS `static/oconeco/css/working.css`; see "Working indicator" below | which calls are cancellable (`onStop`), the step wording, the one tag pair in the layout |
| Header pinning (#197, experiment) | CSS `static/oconeco/css/header-pin.css`, JS `static/oconeco/js/header-pin.js`, fragment `templates/oconeco/header-pin.html` (`picker(id, options, current, persistUrl)`), `com.oconeco.ui.header.HeaderPin`; see "Header pinning" below | `data-site-header` on the header, `data-header` on `<html>`, the stored choice and its POST endpoint |
| Click feedback (#189) | JS `static/oconeco/js/click-feedback.js`, CSS `static/oconeco/css/click-feedback.css`; see "Click feedback" below | the two tags in the layout, once; nothing per template |
| Inline progress (#347) | fragment `templates/oconeco/progress.html` (`polled(id, job)`, `streamed(id)`); see "Inline progress" below | which mode, the job record or the call's step events, the Stop wiring |
| Busy spinner dialog (deprecated, #347) | JS `static/oconeco/js/busy-dialog.js`, CSS `static/oconeco/css/busy-dialog.css`; see "Busy spinner dialog" below | load once in the layout; add `data-busy-dialog="..."` on remote/blocking forms, buttons or `hx-*` triggers (or `OconecoBusyDialog.track(...)` for `fetch`) |
| Confirm dialog (#263) | fragment `templates/oconeco/confirm-dialog.html` (`dialog`, `custom(id)`), JS `static/oconeco/js/confirm-dialog.js`, CSS `static/oconeco/css/confirm-dialog.css`; see "Confirm dialog" below | load once in the layout; add `data-oconeco-confirm="<object + consequence>"` on irreversible or outward-facing triggers (or call `OconecoConfirmDialog.confirm(...)` in JS) |
| Text annotations (Boost / Bury / Note) | fragment `templates/oconeco/text-annotate.html` (`popover`), JS `static/oconeco/js/text-annotate.js`, CSS `static/oconeco/css/text-annotate.css`, pure Kotlin `com.oconeco.ui.annotate.{AnnotatableText,TextAnchor,Reanchorer}`; see "Text annotations" below | the `text_annotation` table and service, the endpoints and roles, per-document caps, what search does with the signals |
| Word / concept cloud (#85) | fragment `templates/oconeco/cloud-panel.html` (`cloudPanel`, built on `panel :: panelopen`), JS `static/oconeco/js/cloud.js`, vendored d3-cloud 1.2.7 under `static/oconeco/vendor/d3-cloud/` (BSD-3, lazy-loaded); see "Word cloud" below | fetching, caching and the JSON-to-rows mapping (`toRows`), what a click does |
| Tabs & segmented controls (#314) | `com.oconeco.ui.tabs.{TabStripModel,TabItem,TabStripVariant}`, fragment `templates/oconeco/tabs.html` (`strip`, `stripAside`), JS `static/oconeco/js/tabs.js`; see "Tabs and segmented controls" below | the tab list, panel contents or endpoints, and the app's own preference store (`saveUrl` POST or `PanelState.tab` PUT) |

Column order: `cols=` (and saved `SavedViewPrefs.columns`) is an ordered list and `TableModelBuilder` honours it (pinned columns first, unknown keys dropped); the chooser reorders with move up/down buttons or Alt+↑/↓ and has a "Reset to default" link (also for `<prefix>_cols`).


Not in it yet: the chrome (left menu, header, Focused/Complete toggle), which still lives in
corpusminder; see "Next" below.

Templates are referenced as `~{oconeco/...}` and scripts as `/oconeco/js/...`. Spring Boot serves
them from the classpath, merged with the app's own `templates/` and `static/`, with no extra
wiring.

## Extension interfaces

Two extension points let the library stay free of corpusminder's domain types while corpusminder
still gets full behavior:

- **`com.oconeco.ui.viewprefs.SavedViewPrefs`** — a plain interface (`pageSize`, `sortBy`,
  `sortDir`, `filterPanelOpen`, `columns`, `searchEngines`, all nullable) that
  `domain.user.ViewPrefs` implements directly (it already had all six fields). `ViewPrefsDefaults`
  in the library takes a `SavedViewPrefs?` and knows nothing else about `User`/`ViewPrefs`;
  `web.table.ViewPrefsDefaults` in corpusminder is a thin facade that resolves the app's
  `User → ViewPrefs` lookup and forwards to the library function.
- **`com.oconeco.ui.keymap.KeymapCatalog`** — a generic lookup wrapper (`find(id)`,
  `inScope(scope, excludingId)`) over a fixed `List<KeymapAction>`. Corpusminder's
  `web.keymap.KeymapActionCatalog` still owns the actual ~20-item action list (it's corpusminder's
  own route/label data) and wraps one `KeymapCatalog` instance over it.

Themes (oconeco-ui#7) need no interface: an app passes its default to `OconEcoThemes` and keeps the
saved id wherever it likes (see "Themes" below).

`PageSizePolicy` did not need a new interface: the library's `com.oconeco.ui.table.PageSizePolicy`
is already generic (`elevated: Boolean` rather than a `User`/`UserRole`), and corpusminder's
`web.table.PageSizePolicy` facade just resolves `User? → elevated` before delegating.

## How an app uses it

Each app has this repo as a **git submodule at `oconeco-ui/`**, pinned to one commit, and
includes the library as an ordinary subproject:

```kotlin
// settings.gradle.kts
include("oconeco-ui-lib")
project(":oconeco-ui-lib").projectDir = file("oconeco-ui/oconeco-ui-lib")
```

```kotlin
// build.gradle.kts
implementation(project(":oconeco-ui-lib"))
```

Why a submodule and not a published jar (decided in #1339 phase 5):

- **No new credentials or infrastructure.** All the repos are private. Cloning the submodule
  uses the same git access every checkout already has: Sean's host, the self-hosted CI runners,
  swarm containers (which mount `~/.ssh` and `~/.gitconfig`) and `deploy-app.sh`'s clean build
  checkouts. GitHub Packages would need a classic token with `read:packages` in every Gradle
  build, a release workflow, and a per-package Actions access grant for each app's CI.
- **The exact commit is pinned** in each app's git history, so a deploy always builds the library
  version that app was tested with.
- **Tailwind sees the sources.** Each app's CSS build scans
  `oconeco-ui/oconeco-ui-lib/src/main/resources/**`, so classes used only in library templates
  are not purged: a `content` glob in `tailwind.config.js` on Tailwind 3, an `@source` line in the
  entry CSS on Tailwind 4 (the standard; see `tailwind-4.md`). A jar would need an extract step before every CSS build.
- **One file to change later.** If publishing ever wins, an app swaps the two `settings.gradle.kts`
  lines for a Maven coordinate. Nothing else in the app refers to how the library arrives.

The app's `settings.gradle.kts` runs `git submodule update --init oconeco-ui` itself when the
directory is empty (a fresh clone or `git worktree add`), and re-syncs it when the pinned commit
changed but the submodule is untouched (detached and clean, as after `deploy-app.sh` resets its
build checkout). If the submodule has local work in it, it only warns.

## Changing the library

1. Make the change in a worktree of **this repo**, build and test it here:
   `./gradlew :oconeco-ui-lib:test`.
2. Open a PR here and merge it with a **merge commit or fast-forward**, not a squash, if an app
   PR already pins the branch commit. Otherwise, re-pin after the merge (step 3).
3. In each app that should take the change: `git -C oconeco-ui fetch && git -C oconeco-ui checkout
   <commit on main>`, then commit the new pointer in the app (`git add oconeco-ui`). Rebuild the
   app's CSS (`npm run build:css`) if templates changed, and run its tests.

An app pins whatever commit it has tested. Apps don't have to move together.

Plugin versions in `oconeco-ui-lib/build.gradle.kts` (Kotlin, Spring dependency-management)
must equal the consuming app's own: Gradle rejects a second version of a plugin already on the
build's classpath. Bump them here and in the apps together.

### Testing the client JS

The library's browser JavaScript has its own headless suite in `tests/js/` (Playwright driving
Google Chrome against static fixture pages; no app, no Spring context). Dev tooling only: it sits
outside `oconeco-ui-lib/`, so nothing from it ships in the library artifact. CI runs it as the
`js` job in `.github/workflows/ci.yml`.

```
cd tests/js && npm ci && npm test
```

Needs Node 22 and Google Chrome installed. Every spec runs twice, once against htmx 1.9.10 and
once against 2.0.11 (the newest 2.x an app vendors), both pinned in `tests/js/package.json`.
Today it covers `click-feedback.js` (needs a slow endpoint, so its spec starts a tiny http server instead of using `file://`), `text-annotate.js` (popover, ENGINE vs MANUAL, painting, keys), `table-expand.js` (toggle, one row open at a time, `e`/`j`/`k`) and `keymap.js`
(single-key shortcuts fire with a checkbox, radio or button focused, not with a text input,
textarea, select or contenteditable focused).

To add a script: add a fixture page under `tests/js/fixtures/` (load the script through
`load.js`'s `data-widgets` attribute) and a `*.spec.js` under `tests/js/specs/`.

## Next

1. **Other apps adopt it**: fand-app first (#1339 carve 2), then SAMlytics, civicstrata and
   spring-search-tempo after their moves to Tailwind 4. Each drops its copied files (for example
   SAMlytics' own `static/js/command-palette.js`) for the submodule.
2. **Chrome extraction**: a nav-model interface the shared left menu and header render against,
   each app supplying its own implementation.
3. **Switch corpusminder, then fand-app, to the lib's themes** (oconeco-ui#7 rollout): corpusminder
   first with before/after screenshots of `/admin/ui-kit` and the corpus page; fand-app next,
   replacing daisyUI's browser-only choice (closes fand-app#1651) and deleting its local
   stopgap token definitions from PR #1887.

## Page actions and `highlight.js` (corpusminder#3408)

Policy section 8 rule 6. A palette payload entry with `"kind": "ACTION"` is listed under "Actions" as
`name — parentName`; Enter opens `route?ocHighlight=<highlight>` (plus `via=PALETTE`) and hands the
entry's `requires` hint to the next page through sessionStorage. Nothing on the page is run.

Load `static/oconeco/js/highlight.js` on every page (after `toast.js` if the app has it). On a load with
`ocHighlight` it strips the param, marks this page's menu link (`[data-oc-nav]`, else `.sidebar-nav`, else
the first `<nav>`; opens closed `<details>`; clicks `[data-oc-nav-complete]` once if the link is missing),
waits up to 3 s for the element, then scrolls, focuses and outlines it for 5 s; a missing or hidden element
gets the `requires` hint as a toast. `window.ocHighlight.highlight(id, {hint})` does the same in-page.

## Omnibar opt-in modes (SAMlytics#904)

`command-palette.js` is one palette for every app. Command mode (go to a screen) needs only
`GET /api/nav/palette`; Search, Ask and the record-jump shorthand need server endpoints that only
corpusminder has. They are **off unless the input opts in**:

```html
<input id="command-palette-input" data-omnibar-features="search ask jump browse" data-omnibar-storage-key="corpusminder.nav.palette.v1" ...>
```

- `data-omnibar-features`: any subset of `search`, `ask`, `glossary`, `jump`, `browse` (space or comma separated). Absent
  or empty means Command only. `search` = Search mode (`#`, Tab, the Web toggle, Ctrl+Shift+F, auto
  mode's router call to `/api/v1/query/omnibar`); `ask` = Ask mode (`?`, Ctrl+J, Tab, auto mode's
  question verdict, the side panel on `/api/agent/sessions`); `glossary` = Glossary mode (`=`, a Tab stop after Ask, a
  Glossary heuresis tab; Enter calls `GET /api/v1/glossary?q=`, never a keystroke, because a miss makes one LLM call on the
  viewer's quota); `jump` = the `g f/t/q/a/c` openers
  (the entity requests themselves still follow the payload's `entityJump` flag); `browse` = a blank query
  lists every screen (uncapped, payload order) after Resume and recent picks, for an app with no
  recent-picks endpoint (without it a blank query lists only Resume and recents, so such an app opens
  to an empty list).
- A mode that is off has no prefix (the character is typed as is), no Tab stop, no shortcut and no
  request. With neither on, Tab is an ordinary Tab and the chip (if the markup has one) reads
  "Command".
- `heuresis` (also a `data-omnibar-features` word): the floating tabbed search dialog (policy section 7, working
  title Heuresis). The header input becomes a launcher; the script builds `#heuresis-dialog` and moves the
  app's `#command-palette-overlay` into it (ids kept), and hides the mode chip and mode menu. The app also:
  links `oconeco/css/heuresis.css`; renders the viewer's saved `panelStates['heuresis']` as JSON in
  `data-heuresis-state` on the input (fields `leftPx`, `topPx`, `widthPx`, `heightPx`, `tab`, `semantic`; absent = centred
  on All); and, to save it, has `<meta name="oconeco-panel-prefs-url">` whose PUT handler stores the new
  `PanelState` fields (reject `!update.isValid` with a 400). Without the meta nothing is saved. On queries of 2+ characters,
  Heuresis's **All** tab shows every opted-in group in fixed order (#321): Places & Content records, top 3 Documents from
  `POST /api/v1/query/omnibar` (parallel, 1.5 s timeout, `"More documents"` header link to Content), top 1–2 Glossary concept
  entries (`GET /api/v1/glossary?q=…&llm=false` when `glossary` is enabled), and explicit `"Ask about '<q>'"` /
  `"Search the web for '<q>'"` rows that switch to those tabs.
- `data-omnibar-storage-key`: the sessionStorage key of the payload cache. Absent keeps
  `corpusminder.nav.palette.v1`.
- **corpusminder turns the three modes on** by adding `data-omnibar-features="search ask jump"` (not `browse`) to the
  omnibar input in `layouts/main.html`, in the same change that bumps its pin to this commit.
  Until that attribute is there, a bumped corpusminder would be Command only.
- Payload entries read by the palette: `id`, `name` (or `label`), `route` (or `path`), `summary`,
  `description`, `keywords` (one space-separated string), `sectionName`, `retired`. `GET
  /api/nav/palette/recent` is optional: a non-2xx answer is treated as "no recent picks".
- Tests: `tests/js/omnibar-features.test.js` (the opt-in parsing) and
  `tests/js/specs/omnibar-features.spec.js` (modes off and modes on in a browser).

### Typed-text highlighting in palette rows (oconeco-ui#231)

Every row kind (pages, actions, records, content) wraps the typed words in `<mark>`: case- and accent-insensitive,
word starts first, then any substring. Rows are built from DOM nodes, so server text is never parsed as HTML.
Fallbacks, all optional on the wire (a payload without them gets the title highlight only):

- Long title, match past the cut: the row shows a window around the match with an ellipsis on each cut side.
- `row.code` (the item's short name, e.g. "850A"): a small monospace chip before the title, highlighted.
- `row.matchedField` other than `title`/`code`: the server `snippet` as a muted second line, highlighted; with no
  snippet, "matched in: <field>".
- No client-side match (fuzzy or stemmed server hit): no highlight, no error.

Style is `bg-warn-soft text-ink` (a pair `ThemesCssContrastTest` already gates in every theme), so it also reads on
the selected row. Server side: seanoc5/corpusminder-spring#4198. Tests: `tests/js/palette-highlight.test.js`.

- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Palette highlight" sample there: one
  row with `<mark class="bg-warn-soft text-ink rounded-sm">850A</mark>` in a title, one with the code chip, and one
  with the muted snippet line, so the mark can be looked at in each theme.

### Collapsible result groups (oconeco-ui#228)

Each result group header in the palette (Content, Web, Records, Actions ...) is a toggle button with a chevron,
`aria-expanded` and `aria-controls`. A collapsed header shows its row count ("Web (3)"; groups that already show a
count keep theirs). A group with no rows (for example the "no web results" notice) has no toggle and is never hidden.

**Keyboard model (every theme, not only Heuresis).** Focus stays in the input. ArrowDown/ArrowUp walk one list of
stops: each header, then the rows of that group; rows of a collapsed group are skipped, so Up from the first row of
a group lands on its header, and Down from a collapsed header lands on the next group's header. The active header is
outlined and exposed through `aria-activedescendant`. While a header is the active stop: Left collapses, Right
expands, Enter flips it (Enter on a row still opens it). Alt+Left/Right stay the Heuresis tab switch. In Heuresis,
Tab also reaches the header buttons, where Enter, Space, Left and Right work as well. Mouse: click the header.

- **Remembered** per tab + group label in `localStorage` (`oconeco.palette.collapsedGroups.v1`), so it survives new
  searches and reloads. The tab is the Heuresis tab id (`all`, `pages`, `content`, `records`, `web` ...) or, without
  Heuresis, the mode (`command`, `search` ...).
- **App options** are read from `window.ocPaletteOptions` (set it before or after the script loads):
  - `onGroupToggle(detail)`: called once per toggle.
  - `collapsedGroups: [{tab, group}]`: the initial state. When the array is present (even empty) it wins and
    `localStorage` is not read, so a server-saved preference beats the browser's. Later toggles still write
    `localStorage`; keep the app's list current from `onGroupToggle`.
- **DOM event** `oconeco:palette-group-toggle` (bubbles, fired on the header) carries the same `detail`:
  `{tab, group, collapsed, query, rowCount, groupOrder}`; `group` is the plain label without a count and
  `groupOrder` is the group's 0-based position in the list. The lib only reports; it sends nothing to a server.
- Tests: `tests/js/specs/palette-group-collapse.spec.js`.

## Ask on a full page (oconeco-ui#203)

Ask answers on a full page by default, or in the side panel when the viewer's setting says so. The side panel's **Full page**
button moves the same agent session to the page (no new question). The page contract:

- **Metas the app renders** (both optional; without the first, Ask is the side panel only, as before):
  `<meta name="oconeco-ask-page-url" content="/ask/{sessionId}">` (a site-relative URL template containing `{sessionId}`) and
  `<meta name="oconeco-ask-open-in" content="page|panel">` (the viewer's saved choice; absent or anything else means `page`).
- **The setting** is `PanelState.askIn` (`page` or `panel`) on panel id `heuresis`, saved through the existing `oconeco-panel-prefs-url`
  PUT (`PanelStateUpdate.askIn`; `!isValid` for any other value). With `heuresis` on, the Ask tab shows an "Ask opens in" select
  (Full page / Side panel) that saves it; the app renders the saved value into the open-in meta (and `data-heuresis-state`).
- **The page**: the app serves the route (it hosts the agent) and renders `oconeco/ask-page :: askPage(sessionId, turns, running, contextPath, contextLabel)`
  inside its layout, with `static/oconeco/js/ask-page.js`. `turns` carry `.question` and `.answer`; `running` is true while the last answer is
  still being written. The script re-attaches to `GET /api/agent/sessions/{id}/events` when running and posts follow-ups to
  `POST /api/agent/sessions/{id}/messages`, the same endpoints the panel uses.
- **Working indicator:** the page waits with the same `oconeco/working` line as the panel (#204), above the conversation: same step wording, n of N, seconds, stall notice and Stop. The host layout loads `css/working.css` and `js/working.js` next to `ask-page.js`; without them the answer still streams, just with no progress line.
- **Live step log (#322):** while an answer is working, `ask-page.js` appends a compact collapsible `<details data-ask-steps aria-live="off">` to the active turn in `[data-ask-log]` (no extra markup or CSS needed). It renders one plain-text row per event (`textContent` only), folds into a one-line summary (`"8 steps · 23 tool calls · 4 min 12 s"`, disclosure to reopen) on the first `token`, and stays folded in the transcript after `done`. All new SSE fields are additive and optional (older servers degrade cleanly):
  - `status`: `message`, optional `step`, `maxSteps`, `phase` (`model` | `tools` | `cap`), and heartbeat fields `waitingSeconds`, `provider`, `model`. A `status` carrying numeric `waitingSeconds` updates the current `"waiting on <model>"` row in place and calls `work.beat()` (preventing the 20 s stall line) without sending ticking seconds to the `aria-live` region.
  - `tool_call`: `toolName`, optional `args` (raw JSON string or object; shows `'args.query'` when present, else raw args truncated to ~60 chars), optional `step`, `maxSteps`.
  - `tool_result`: `toolName`, optional `resultPreview` (not shown in the compact row), optional `hitCount` and `elapsedMs` (appends `→ N hits (1.2 s)` to the matching tool row when sent, else leaves the row unchanged) and calls `work.beat()`.
  - `error`: `message` (optional `step`, `maxSteps`) — renders an error row in the step log in addition to the existing `[data-ask-note]` and keeps the log open when the run fails before tokens.
  - `done`: `status`, optional `answeredAtCap`, optional `stepCount` (used for the summary step count when higher than observed `step` frames).
- **Markdown (#249):** finished answers render as formatted text in the side panel and on the page, through `static/oconeco/js/markdown-lite.js` (load it before `command-palette.js` / `ask-page.js`; without it answers stay plain text). The renderer builds DOM nodes and never puts model text in `innerHTML`: headings, bold/italic, inline and fenced code, bullet/numbered lists (one nested level), paragraphs, and links only for `http(s)` and site-relative URLs (anything else, and any raw HTML such as `<img onerror=...>`, shows as the characters). While an answer streams it is plain text; it is rendered when the stream ends (done, Stop or a dropped connection). A "Markdown: on/off" button (panel header, page header) flips it; off shows the raw text in a `whitespace-pre-wrap` block. The choice is `PanelState.askMarkdown` (null = on) on panel id `heuresis`, saved through the same prefs PUT as `askIn`; the app renders it back as `<meta name="oconeco-ask-markdown" content="on|off">` (absent = on), which the page reads and the panel uses when Heuresis is not on. Tests: `tests/js/specs/ask-markdown.spec.js`, `PanelStateAskMarkdownUpdateTest`; screenshots in `docs/evidence/249-markdown/`.
- **Auto mode question words (#249):** two or more words starting with who what why how should can is does explain summarize summarise compare where when which whose are do did will would could was were has have list, or "tell me ..." (three or more words); a trailing `?` always counts. One word alone never flips. Unit test: `tests/js/question-shaped.test.js`. The server-side copy (corpusminder's `OmnibarModeRules.kt`) is filed separately.
- **Replay requirement (#376):** a stream the page opens for a running answer starts the live answer and step log empty and renders
  the server's replay. On a dropped connection the page closes the source itself (the browser's automatic reconnect would send
  Last-Event-ID and the server would skip what the page had already shown) and opens a new one: delays 1, 2, 4, 8, 8 s, at most 5 tries
  in a row, then the "Connection interrupted" note. The count resets only on a frame that is new progress, never on a bare `error`
  event (every `error` listener sees it) or on the `status: connected` frame the server sends on every connection. The reconnect
  keeps the text and step log and decides on the first frame after `connected` (server: corpusminder `AgentApiController`; live events carry
  `id:` = a per-session sequence number rising by 1, a finished session is replayed in full from the database with no ids):
  - id present (`event.lastEventId`): keep everything, skip frames with id <= the last rendered one. If the first new id is greater
    than last + 1, events fell out of the server's replay buffer (`AgentEventPublisher.REPLAY_BUFFER`, 200 events, one per streamed
    token chunk), so a short note says part of the answer may be missing.
  - no id: the full replay of a finished run. Clear the answer and step log once and render everything.
  Stop, a finished answer and an htmx swap-out cancel a pending retry. Specs (fake server with a 200-event buffer): drop after 300 tokens,
  session finished during the drop, more than 200 events missed, step log not doubled, and the retry limit under a bare `error` event.
- **Tests:** `tests/js/specs/ask-page.spec.js`, `ask-page-working.spec.js` and `ask-page-step-log.spec.js`, `ask-page-reconnect.spec.js` (fixture `tests/js/fixtures/ask-page.html`), `AskPageFragmentTest`, `PanelStateAskInUpdateTest`.

## Text annotations (SAMlytics#807)

Select text in a `[data-annotatable]` container and a popover offers Boost, Bury or Note. It was built in SAMlytics
(SAMlytics#833 to #836) and upstreamed here verbatim apart from the points below (SAMlytics#838); the design is
`docs/design/text-annotations.md` in that repo. The lib holds no route, table or domain type: the page says where to POST
through data attributes.

- **Page contract** (data attributes on the container; the full list is the header of `text-annotate.js`):
  `data-annotatable`, `data-annotate-url` (absent means a read-only viewer: painting only), `data-annotate-notice`,
  `data-annotate-doc`, `data-annotate-base`, and optionally `data-annotate-engine` / `data-annotate-query`,
  `data-annotate-offsets="none"` (a fragment such as a search snippet), and `data-concept` on a `<mark>`.
  Saved spans are painted from any `[data-notice-id][data-doc-key][data-anchors]` element holding a JSON list of
  `{action, start, end, status}`. The page also provides `#annotation-toast` (an `aria-live` region) and a
  `[data-annotations-host]` element that receives the `annotations-changed` event after a save.
- **Wiring:** one `th:replace="~{oconeco/text-annotate :: popover}"` per page, `oconeco/css/text-annotate.css` loaded
  after the app stylesheet (unlayered), and `oconeco/js/text-annotate.js` after `keymap.js`.
  Keys (`a`, `m`, `Shift+M`, popover-local `b` `u` `n`, `Ctrl+Enter`) register through `keymap.js`.
- **Kotlin:** `AnnotatableText.of(html)` is the one definition of the text the browser selects in and the server
  re-anchors against. `Reanchorer` re-finds a span after the text changed (exact, moved, duplicate quote, fuzzy, orphan).
- **Colour is never the only cue:** boost is a solid underline, bury dotted, note wavy, each also a hue. Painting uses the
  CSS Custom Highlight API; a browser without it shows the notes list but no in-text painting.
- **Differences from the SAMlytics copy:** the fragment uses the lib's own `ta-*` classes (SAMlytics' copy uses its
  `ui-*` ones), and the painter finds anchor lists by data attributes rather than SAMlytics' `.wl-annotations` class.
  Markup that carries the data attributes works with either.
- **Tests:** `tests/js/specs/text-annotate.spec.js` (fixture `tests/js/fixtures/text-annotate.html`, twelve cases on
  each htmx line), `AnnotatableTextTest`, `ReanchorerTest`, `TextAnnotateFragmentTest`.
- **Not here yet:** a ui-kit page case. The lib has no ui-kit page (apps host their own `/admin/ui-kit`); the fixture above
  is the nearest thing until an app adds the case.

## Word cloud (#85)

One renderer for SAMlytics and corpusminder-spring. `cloud.js` works from a plain `<script>`; the panel fragment is optional.

```js
OconecoCloud.render(box, rows, { view: 'cloud', height: 160, minPx: 11, maxPx: 33, maxWords: 50, showCount: false,
  label: 'Term cloud', emptyMessage: 'Nothing to show yet.',
  onClick: row => {}, classOf: row => '', datasetFor: row => null, onRendered: svg => {} });
OconecoCloud.fetchAndRender(box, url, { toRows: json => rows, ...sameOptions });
OconecoCloud.onFirstOpen(panelId, () => {});   // runs once, now if the panel is open else on first open
```

- **Rows** are `[{text, weight, ...}]`; the app maps its own JSON in `toRows`. Keep the app's count on `count` (the tooltip shows `text (count)`), never in `weight`'s place: d3-cloud overwrites a word's `weight`, so the renderer lays out private copies and the caller's rows are never touched.
- **Look:** fill is `var(--oc-cloud-fill, var(--accent))`, font is inherited. Both `view: 'chips'` and `view: 'cloud'` draw each word/phrase as a distinct rounded pill on `--surface` with a `--hairline` border inside a faint `--page` well (`chipStyle: 'well'`, default) so multi-word concepts never visually merge; pass `chipStyle: 'tinted'` to flip to a transparent well with `--accent-soft`/`--surface-2` pills, or override `--oc-cloud-well` / `--oc-cloud-chip-bg` / `--oc-cloud-chip-border`. `view: 'cloud'` sizes by a square-root scale between `minPx` and `maxPx` (11 to 33 px; top quarter semibold; `padding: 10` default); pass `maxPx: 56, height: 360` for the large dialog size. `view: 'chips'` has three sizes (oconeco-ui#168, simplified in #395): words ranked by count, split into thirds by rank, set by the CSS classes `oc-cloud-sm` / `-md` / `-lg` = 12 / 15 / 19 px; equal counts share a size, there is no weight or ink step inside a size, and `minPx`/`maxPx` are ignored. The old `tiers` option is gone; a caller that still passes it gets these same chips and no error. `showCount: true` (chips) adds a muted `(count)` after each word; the tooltip is unchanged.
- **`onClick`** makes words `tabindex=0 role=button` with Enter/Space and a focus outline. `view: 'chips'` draws a plain wrapped list with the same contract and never loads d3.
- **Staleness:** a newer `render`/`fetchAndRender` on the same box wins; an older layout or response is dropped.
- **d3-cloud** loads on the first `cloud` render from `vendor/d3-cloud/` (override with `OconecoCloud.d3Url` or `data-d3-src`). If it cannot load, the words are drawn as chips and nothing throws. The box needs no child element; the renderer owns its contents (loading, empty and error text included).
- **Panel:** `th:replace="~{oconeco/cloud-panel :: cloudPanel(id, title, headerRight, controls, open)}"` is collapsed by default (`open=false`; a saved state wins) and holds `controls` plus an empty `{id}-cloud` box. It uses `panel :: panelopen`, the same as `panellevel` with a trailing `defaultOpen`. `panel.js` now fires a bubbling `oconeco:panel-toggle` event (`detail: {panelId, open}`) after each toggle.

## Click feedback (oconeco-ui#189)

After a click that leaves the page or starts a request, the app shows at once that it saw it: a thin
progress bar at the top and a busy state on the clicked element. One delegated listener, so no
`onclick` on links and no `hx-indicator` on buttons.

- **Load it once in the layout** (after htmx): `<link rel="stylesheet" href="/oconeco/css/click-feedback.css">` and `<script src="/oconeco/js/click-feedback.js" defer></script>`. No template changes.
- **What starts it:** a same-origin `<a href>` click (primary button, no modifier key, not `target=_blank`, no `download`, not `#...` or `javascript:`, not a same-page hash jump); a `<form>` submit (not `method=dialog`, not `target=_blank`); an htmx request (`htmx:beforeRequest`). Anything another handler already cancelled (`preventDefault`) is skipped, so a boosted link or `hx-post` form counts once, through htmx.
- **What ends it:** `pageshow` (also the back/forward cache); `htmx:afterRequest` (not only `afterSettle`, which a 204 or a failed request never reaches), `sendError`, `timeout`, `xhr:abort`; or 45 s after the start, for a link that never unloads the page (a file download).
- **Threshold:** the bar and the dimmed/spinner state appear 150 ms after the click, so a fast page never flickers. Nothing delays or blocks the click (the bar has `pointer-events: none`).
- **Busy element:** the script sets `aria-busy="true"` on the clicked link, the submit button (or the form) and the htmx trigger. htmx itself sets `htmx-request` on its trigger. The CSS dims links, buttons, summaries, labels, selects and button/checkbox/radio inputs (not text fields) with either, shows a `progress` cursor and, on links, buttons and summaries, a small spinner (their `::after`; an element that already uses `::after` loses it while busy).
- **Reduced motion:** `prefers-reduced-motion: reduce` gets a static "Loading…" strip at the top instead of the sliding bar and the spinning spinner.
- **Opt out:** `data-no-progress` on the element or an ancestor. htmx polls (`hx-trigger` with `every`, such as the job card) are skipped without it, since a background refresh is not a click. Other non-click triggers (`load`, `revealed`, `keyup`) do show the bar, as the issue asks ("every `hx-*` trigger"); a search-as-you-type input shows the bar but is not dimmed, since text fields are left out of the busy style.
- **Colour:** `--accent` and `--accent-soft` from `themes.css`, with a plain fallback.
- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Click feedback" section with a link to a deliberately slow route (a `/admin/ui-kit/slow?ms=3000` that sleeps), a form posting to it, and an `hx-get` button to it, so the bar, the busy state and the reduced-motion strip can be looked at. `tests/js/fixtures/click-feedback.html` shows the markup and `tests/js/specs/click-feedback.spec.js` the slow endpoint.
- **Test:** `tests/js/specs/click-feedback.spec.js` runs against the three htmx builds. On an idle machine the bar shows at about 152 ms; the spec allows 400 ms because the rest of the suite runs in parallel.

## HTMX resilience (oconeco-ui#264)

Shared HTMX 2.x resilience helpers (`static/oconeco/css/htmx-resilience.css`, `static/oconeco/js/htmx-resilience.js`) so slow `kdeyoga` responses and partial backend failures stay calm, informative, and recoverable without blanking or breaking the page.

- **Load once in the layout** (after `htmx`, alongside `click-feedback` and `toast.js`): `<link rel="stylesheet" href="/oconeco/css/htmx-resilience.css">` and `<script src="/oconeco/js/htmx-resilience.js" defer></script>`. Double loading is guarded (`window.__oconecoHtmxResilienceLoaded`), all listeners are delegated once on `document`/`window`, and element-scoped timers and tracked state are cleaned up on `htmx:beforeCleanupElement` and `pageshow`.
- **Slow-swap dimming:** when an HTMX request targeting a table, panel, or block container exceeds `350 ms` (override via `data-slow-ms` or `OconecoHtmxResilience.config({ slowMs })`), keeps existing rows/content visible at 60% opacity (`.oc-swap-dimmed`, `cursor: progress`) and sets `aria-busy="true"` without changing geometry (no layout jump). Works alongside `click-feedback.js`: adds no fifth loading indicator and never claims or clears `aria-busy` when another script already set it on the same element. Skips full-document (`<body>`) swaps, inline controls, optimistic toggles, `hx-swap="none"`, and `every` polls; opt out with `data-no-dim` or `data-no-resilience`.
- **Inline panel error + Retry:** on `htmx:responseError` (when not already swapped, so 422 validation fragments stay untouched), `htmx:sendError`, or `htmx:timeout`, inserts a compact `--bad`/`--bad-soft` bordered card (`.oc-resilience-error`, `role="alert"`) inside `[data-panel-body]` (for `oconeco/panel`), before `<table>` / `<ul>` / `<ol>` (for table/list targets), or at the top of the target container — keeping existing content visible and never dumping raw JSON or stack traces. Shows one plain-language sentence (override via `data-error-message`), a copyable `HTTP <status> · [request-id ·] <UTC timestamp>` (`NET_ERR` / `TIMEOUT` for network/timeout) with a **Copy** button, and a **Retry** button. **Retry** replays `GET` automatically via `htmx.ajax`; for non-`GET` methods it re-triggers the original element (`requestSubmit()` / `click()` / `change`) so confirmation dialogs and validation still run. Opt out with `data-no-error-card` or `data-no-resilience`.
- **Optimistic toggles with rollback (`data-optimistic-toggle`):** opt-in boolean toggles — `<button aria-pressed>` state pills (standalone or inside an HTMX `<form>`), `[aria-checked]` switches, and `<input type="checkbox">` — flip immediately on `htmx:beforeRequest` (swapping `ui-badge-ok` / `ui-badge-neutral` and known `On`/`Off` pairs by default, or custom `data-on-label` / `data-off-label` and `data-on-class` / `data-off-class`), mark `data-optimistic-pending="true"`, and on failure automatically roll back every changed attribute/class/label and call `window.toast.error(...)` (existing `toast.js` API). Fires bubbling `oconeco:optimistic-toggle` and `oconeco:optimistic-rollback` events.
- **Double-click rule:** the pill flips at once and a second quick click cancels the first request, but the server may already have handled it, so a "flip it" endpoint under `hx-sync="this:replace"` can leave the pill opposite to the stored value (measured: pill On, server Off). Pick one: (a) keep the default sync (requests queue and each flip lands); (b) post the wanted value, not "flip it", e.g. `hx-vals="js:{on: document.getElementById('digest-pill').getAttribute('aria-pressed') !== 'true'}"` with an endpoint that stores `on` (a repeated request is then harmless, so `this:replace` is safe); or (c) swap in the server's state (no `data-optimistic-toggle`). Checkboxes already send their own value, so they are safe either way.

  ```html
  <!-- Explicit value: the pill asks for the opposite of what it shows when clicked. -->
  <button id="digest-pill" type="button" class="ui-badge ui-badge-neutral"
          aria-pressed="false" data-optimistic-toggle
          hx-post="/settings/digest" hx-swap="none"
          hx-sync="this:replace"
          hx-vals="js:{on: document.getElementById('digest-pill').getAttribute('aria-pressed') !== 'true'}">Off</button>
  ```
  Why it holds: htmx reads `hx-vals` before the pill's optimistic flip, and a replaced request has already been rolled back to the last confirmed state, so a second quick click asks for the same value again and the server ends on it. Never try to guess the server's state in the browser after a cancelled request. The spec `tests/js/specs/htmx-resilience.spec.js` ("Double clicks") runs both safe shapes against a real 400 ms server.
- **Accessibility & themes:** uses OconEco theme tokens only (`--bad`, `--bad-soft`, `--surface`, `--surface-2`, `--ink`, `--line`, `--line-strong`, `--accent`), pairs colour with an icon + screen-reader `"Error:"` prefix, and turns off transitions under `prefers-reduced-motion: reduce`.
- **Tests:** `tests/js/htmx-resilience.test.js` (pure helpers) and `tests/js/specs/htmx-resilience.spec.js` (fixture `tests/js/fixtures/htmx-resilience.html`).

## Request notice (oconeco-ui#417)

One page-wide notice when a background request fails, so a page with no error handling of its own does not fail silently (`static/oconeco/js/request-notice.js`, `static/oconeco/css/request-notice.css`). It sits beside `htmx-resilience.js`: the resilience error card is local to a panel and has a Retry; this notice says the server is unreachable or the session ended, for the whole page. It does not need `htmx-resilience.js`, and neither needs the other.

- **Setup (client):** load once in the layout, after htmx: `<link rel="stylesheet" href="/oconeco/css/request-notice.css">` and `<script src="/oconeco/js/request-notice.js" defer></script>`. Load it early (it wraps `window.fetch`, and only calls made after it loads are seen). Guarded against double loading (`window.__ocRequestNoticeLoaded`). `data-sign-in-href="/login"` on the script tag sets the Sign in link (default `/login`). No template changes.
- **What it shows:** "Can't reach the server." when an htmx request gets no answer (`htmx:sendError`, `htmx:timeout`) or a `fetch` rejects. "You're signed out." with a **Sign in** link on a 401. One notice at a time: the newest failure replaces the one shown. It is a `role="status"` polite live region created at load (empty until needed), a slim bar at the top; never a dialog, never takes focus. The close button hides it; a closed notice stays closed until it clears, so a polling request does not bring it back every few seconds.
- **When it clears:** the network notice clears on the next HTTP answer of any kind (even a 500 proves the server is reachable). The signed-out notice stays until closed or the page reloads, since a public endpoint answering 200 does not mean the session came back.
- **What it ignores:** cross-origin requests; cancelled requests (`htmx:abort` / `hx-sync` replace, `AbortController`, and failures while the page is unloading); responses other than 401 (a 4xx/5xx is the component's own business).
- **It only observes:** htmx events are read on `document`; `fetch` is wrapped so the caller gets the same promise, response and error. A component that shows its own error opts out: `data-no-request-notice` on the htmx trigger, its target or any ancestor, or `fetch(url, { oconecoNotice: false })`. The command palette opts its page-list request out (it has its own failure row, #416).
- **Next to the resilience card:** a failed panel request can show both (the card in the panel, the notice for the page). That is intended for an outage; give a region `data-no-request-notice` when it should show only its own error.
- **API:** `window.requestNotice.report('network' | 'auth')`, `.clear()`, `.current()`, for code that makes requests some other way (WebSocket, SSE, `XMLHttpRequest`).
- **Server half (required for the 401 notice):** a background request (htmx or a plain `fetch`) from a signed-out user must get **401**, never a redirect to the login page. A redirect makes the browser follow it silently and hand the caller the login HTML with status 200, so no client can tell "signed out" from success (htmx would even swap the login page into a panel). Full-page navigations keep redirecting. A plain `fetch` sends no `HX-Request` or `X-Requested-With` header and an `Accept` of `*/*`, so match on `Sec-Fetch-Mode`, which is `navigate` for a page load and something else (`cors`, `same-origin`) for `fetch` and XHR. **Limit:** browsers send `Sec-Fetch-Mode` only on secure origins (https, or http on localhost). On a plain-http host, a signed-out plain `fetch()` carries no such header and still gets the login redirect. Callers on plain-http hosts must therefore send `X-Requested-With: XMLHttpRequest` themselves (htmx requests are already matched by `HX-Request`); the snippet below matches that header too. In Spring Security:

  ```kotlin
  http.exceptionHandling { ex ->
      ex.defaultAuthenticationEntryPointFor(
          HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED),
          RequestMatcher { req ->
              req.getHeader("HX-Request") == "true" ||
              req.getHeader("X-Requested-With") == "XMLHttpRequest" ||
              req.getHeader("Sec-Fetch-Mode")?.let { it != "navigate" } == true
          },
      )
  }
  ```

  `defaultAuthenticationEntryPointFor` adds to the app's normal login entry point; an explicit `authenticationEntryPoint(...)` in the same block would override it, so use only one of the two forms. Check it with `curl -i -H 'Sec-Fetch-Mode: cors' https://app/some-page` (expect 401), with `-H 'X-Requested-With: XMLHttpRequest'` instead (expect 401), and with neither header but `-H 'Accept: text/html'` (expect a 302 to login). Send the `Accept: text/html` explicitly: curl's default `Accept: */*` can make Spring pick the first registered entry point, the 401, so a bare curl proves nothing. Session-timeout and CSRF failures for these requests should also answer 401/403, not a redirect. An app behind a proxy that redirects to a login host, such as Cloudflare Access, shows the network notice instead, since the browser blocks that cross-origin redirect.
- **Per-app trial order:** CorpusMinder first, then fand-app, SAMlytics, civicstrata and spring-search-tempo, each as its own issue in that repo.
- **Tests:** `tests/js/specs/request-notice.spec.js` (fixture `tests/js/fixtures/request-notice.html`, a real http server that goes away and comes back; all three htmx builds plus Firefox): server down, back up, signed out (htmx and fetch), a 500, one-at-a-time, cancelled requests, opt-out, cross-origin, close-and-return.

## Busy spinner dialog

> **Deprecated (oconeco-ui#347).** Do not use it in new code; nothing is removed, so existing pages keep working. Migrate by what the wait is:
> - a server job the page polls (sync, import, embed): `oconeco/progress :: polled(id, job)` ("Inline progress" below), which shows counts, rate, time left and a stall warning where the action started, instead of a modal;
> - one in-flight browser-side call (LLM, GitHub, IMAP, Brave, Solr): `oconeco/progress :: streamed(id)` driven by `OconecoWorking`, with Stop if the call can be cancelled;
> - a short blocking form post: drop the attribute; `click-feedback` (top bar and busy state after 150 ms) already covers it.
> - `data-busy-download` (file downloads) has no replacement yet; leave it in place until one exists.
> Remaining consumers (rough count of files mentioning it, verify per app): corpusminder-spring 47, fand-app 39, civicstrata 7; SAMlytics 0.

Immediate modal working feedback for remote calls (GitHub, LLM/AI, IMAP, Keycloak/Cloudflare, Brave, CorpusMinder, Hamilton, Solr) and blocking server actions where the subtle 3px top bar from `click-feedback` is not enough.

- **Load once in the layout:** `<link rel="stylesheet" href="/oconeco/css/busy-dialog.css">` and `<script src="/oconeco/js/busy-dialog.js" defer></script>`.
- **Declarative attributes:** put `data-busy-dialog="Approving & merging PR on GitHub…"` (plus optional `data-busy-detail="…"`) on a `<form>`, submit `<button>` (including `formaction` buttons), `<a href>`, or any `hx-*` element. Opens a themed native `<dialog>` immediately, shows elapsed seconds, disables the submit button after submission (preserving submitter `name`/`value`), reveals "Still working…" + Dismiss after 15 s, and closes automatically on HTMX completion/error or `pageshow`.
- **Downloads:** use `data-busy-download="Building workbook…"` on file-download forms/links so a non-modal corner notice appears instead of a blocking dialog.
- **Programmatic `fetch()` API:** `OconecoBusyDialog.open(message, { detail, slowMs })` and `OconecoBusyDialog.track(promise, message, options)`.
- **Test:** `tests/js/specs/busy-dialog.spec.js` (fixture `tests/js/fixtures/busy-dialog.html`).

## Inline progress (oconeco-ui#347)

`oconeco/progress` is the one inline progress line for a wait inside a page. Two feeds, one look and one contract; pick by where the progress comes from, never both for the same wait:

| Mode | Use when | Fragment | Shows |
|---|---|---|---|
| polled | a server-side job the page polls | `oconeco/progress :: polled(id, job)` (a `JobProgress`) | state, stage, `n of N (pct%)`, rate, time left, stall warning, Stop and Details |
| streamed | one in-flight call fed by browser-side events | `oconeco/progress :: streamed(id)`, then `OconecoWorking.mount` and `start` / `step` / `done` | current step, `n of N` when known, elapsed seconds, stall warning, Stop |

```html
<th:block th:replace="~{oconeco/progress :: polled('sync-' + ${acct.id}, ${acct.syncJob})}" />
<th:block th:replace="~{oconeco/progress :: streamed('ask-progress')}" />
```

- **No second look.** `polled` renders `oconeco/job-progress :: jobProgressCompact` and `streamed` renders `oconeco/working :: indicator`; the poll endpoint must return `polled` (same id) for a line rendered with `polled`: plain `jobProgressCompact` from the endpoint would drop the status role and bring the outer live region back after the first swap. Load `css/working.css` and `js/working.js` for `streamed` as in "Working indicator".
- **Shared contract.** Exactly one `role="status"` per line: the step text (streamed) or the state word (polled, through `JobProgress.statusRole`, which `polled` switches on, and which also drops the compact root's outer `aria-live` so the state word is the only live region; a direct `jobProgressCompact` or `jobProgress` call renders as before, without it). Counts, seconds and glyph are not live regions. A stall is said in words ("No progress for ...", "still waiting on the model"), not by colour alone. `prefers-reduced-motion`: nothing animates (the streamed glyph stops pulsing; the polled line never animates), and the seconds still count. Colours are theme tokens only.
- **Polling and the detail card (#486).** The compact poll skips a tick while its detail card is open or during the ~400 ms open delay, and never because of `:hover` (touch browsers keep it after a tap, and it outlives Escape under a still mouse). `hover-card.js` marks the state word `data-hover-card-opening` for the delay only.
- **Tests:** `ProgressFragmentTest` (both modes, the one status region, compact output unchanged), `tests/js/specs/progress.spec.js` (fixture `tests/js/fixtures/progress.html`: streamed step, `n of N`, stall, Stop; both modes under reduced motion), `tests/js/specs/job-progress-compact.spec.js` (polling and the card, Escape and touch cases).

## Compact job progress (oconeco-ui#483, policy §5 "Long-running job status")

`oconeco/job-progress :: jobProgressCompact(id, job)` is the same polled job in about a quarter of the full card's height (50 px against 210 px for corpusminder's card at 1280 px, 68 px when a stall, failure or partial line is added; gallery: `tests/screens/fixtures/job-progress-gallery.html`, screenshot `docs/screenshots/job-progress-compact-gallery.png`). Use it inside another page's row or panel. The full `jobProgress(id, job)` is unchanged. The same `JobProgress` feeds both and the poll endpoint returns whichever form the page rendered (id and target are the same).

```html
<th:block th:replace="~{oconeco/job-progress :: jobProgressCompact('sync-' + ${acct.id}, ${acct.syncJob})}" />
```

Line 1 (wraps when narrow): state word, stage or waiting text, `n of N (pct%)`, rate, time left (`took ...` once finished), results link when finished, and Stop and Details at the right. Line 2: a thin bar, only when a total is known (no total: count and rate, no bar). Extra lines appear only for a stall, a failure (error summary, one truncated line) or a partial result (succeeded / failed / skipped). Hover the state word, or press `i` while it has keyboard focus, for the detail card: started, started by, updated, elapsed, breakdown, full error, last checked (focus alone does not open it; `hover-card.js`). While that card is open, or during its ~400 ms opening delay (`hover-card.js` sets `data-hover-card-opening` on the state word for that delay only; never `:hover`, #486), no new poll starts, because the swap would close the card (or land just before it opens and close it). A poll already in flight when the card opens can still swap and close it; the card then reopens on the next hover. Polling carries on when the card closes, so a job that finished meanwhile shows its final state on the next tick (up to `pollSeconds` later). The full form is unchanged.

New optional `JobProgress` inputs (all default to null, the full form ignores them):

| Input | Meaning |
|---|---|
| `waitingText` | Caller text for a queued job, e.g. "Waiting for the other sync on this account"; replaces stage and counts. |
| `startedBy` | Who started it (detail card). |
| `stopUrl` | POST endpoint for Stop; the button shows only while the job is not finished, and the response is this fragment again. No URL, no button. The button is a plain htmx `hx-post`: the library adds no CSRF token to it, so the app layout must send one on every htmx request (for example `hx-headers` on `<body>` or an `htmx:configRequest` listener that reads the `_csrf` and `_csrf_header` meta tags the library's own scripts already use), or Stop gets a 403. Not verified against each app's layout from this repo. |
| `detailsHref` | Link for Details. No link, no button. |

Derived: `partial` (finished, succeeded, with at least one failure; the word reads "Partial"), `waiting`. Polling, `aria-live="polite"`, no `role="alert"` on the stall line, and "finished jobs drop `hx-trigger`" are exactly the full form's rules.

## Working indicator (oconeco-ui#204, policy §5 "Waiting on an agent or an LLM")

One animated line for anything that waits on an agent or an LLM: Ask first, Discover RAG/Chat and agent sessions next. It replaces the small muted status line that used to sit at the bottom of the Ask panel.

- **Load it** (before `command-palette.js`, which uses it when present): `<link rel="stylesheet" href="/oconeco/css/working.css">` and `<script src="/oconeco/js/working.js" defer></script>`.
- **Markup:** `th:replace="~{oconeco/working :: indicator('my-id')}"` renders a hidden shell; or `OconecoWorking.mount(div)` on an empty `div` builds the same DOM (the Ask panel does this). `WorkingFragmentTest` and `tests/js/specs/working.spec.js` pin both to the same shape.
- **API:** `var w = OconecoWorking.mount(el, {onStop, escScope, stallMs, stallText})`; `w.start(step, {n, of})`, `w.step(text, {n, of})`, `w.beat()` (activity without a new step), `w.done()`, `w.cancel()`, `w.fail(text)`, `w.hide()`, `w.stop()`, `w.canStop()`. `onStop` is what shows the Stop button; `escScope` makes Esc inside that element call it.
- **Shows:** glyph cycling `· ✢ ✳ ✶ ✻ ✽` in `--accent` (~16 px), the step in `--ink`, `(n of N)` when known, elapsed (`12 s`, `1 min 05 s`) and Stop.
- **Stall:** no `step` or `beat` for 20 s (`stallMs`) keeps the current step and adds the stall text, "Reading 6 documents · still waiting on the model (2 of 5), 34 s" (with no step: "still waiting on the model, 34 s"; seconds since the last event) in `--warn`, with `data-stalled` on the root; the next event clears it.
- **Which component:** polled server job with item counts, rate and ETA is `oconeco/job-progress`; one in-flight call fed by browser-side events with an unknown total is `oconeco/working`.
- **Accessibility:** only `[data-working-step]` is the `role="status" aria-live="polite"` region; glyph and seconds are `aria-hidden`. `prefers-reduced-motion`: still glyph (and no pulse), seconds still count.
- **Ask panel (command-palette.js):** the line sits between the panel head and the answer log. Steps come from the SSE `status` and `tool_call` events (`step` / `maxSteps` numbers, when the server sends them, give `n of N`); the first `token` sets "Writing the answer" and later tokens are heartbeats. **Stop** (and Esc while an answer runs; a second Esc closes the panel) closes the stream and frees the follow-up box. The server is not told: no cancel endpoint is known, so it may still finish the answer.
- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Working indicator" section with four lines: running (`w.start('Reading 6 documents', {n: 2, of: 5})`), slow (`stallMs: 2000` and a step that never changes), done (`w.done()`), cancelled (`w.cancel()`). `tests/js/fixtures/working.html?demo=1` shows all four states with the markup to copy.
- **Test:** `tests/js/specs/working.spec.js` (steps, elapsed, the 20 s stall with a fake clock, Stop, Esc, reduced motion, four themes) and `tests/js/specs/ask-working.spec.js` (the Ask panel end to end with a fake `EventSource`).

## Frame: collapse the menu and focus mode (oconeco-ui#196, #273, UI policy §8 "The frame")

`oconeco/frame` (fragment), `static/oconeco/js/frame.js` and `static/oconeco/css/frame.css`. The fragment comment in `templates/oconeco/frame.html` is the contract; this is the adoption checklist.

- **Load** `frame.css` and `frame.js` (after `keymap.js`) in the layout; keep `<meta name="oconeco-panel-prefs-url">`. Pages always **load in full view** (left menu in its saved rail state + right helper rail visible); only preferences are persisted in the panel-prefs store using `PanelState.open` (`frame.sidebar`, `frame.autofocus`, `frame.autofocus.always`; `FrameState` documents each id).
- **Mark up** the menu `data-frame="sidebar"`, the right helper/details rail `data-frame="details"` (optionally the main column `data-frame="main"`), each menu entry `data-frame-item` with its text in `data-frame-label`, group headings `data-frame-group-title`, group lists `data-frame-children`, and any auxiliary `oconeco/panel` (or `<details>`) that should fold during focus with `data-focus-collapse`. Put `oconeco/frame :: collapseButton('<sidebar id>')` at the bottom of the menu and `oconeco/frame :: focusControls` in the header. When `data-frame="details"` sits inside an `oconeco/split` row or CSS Grid, `frame.css` hides the split handle and expands the main column to 100% automatically.

**Collapsing the right rail on its own (oconeco-ui#338).** An `oconeco/split` row with `data-oc-split-open="false"` hides every child except the start column and the handle (`frame.css`, `lg` and up). The collapse needs both `split.js` (state, toggle, saving) and `frame.css` (the rule that hides the rail); a page with only `split.js` toggles the attribute but nothing hides. Render the attribute from `PanelState.open` (`th:attr="data-oc-split-open=${splitPs != null and splitPs.open == false ? 'false' : 'true'}"`), put `oconeco/split :: toggle('<id>', 'Details', <badge or null>)` at the right end of the page toolbar (same place open or closed), and give the start column `id="<id>-start"` for the handle's `aria-controls`. The toggle carries `aria-expanded` only (no `aria-pressed`, no `aria-controls`), so the rail needs no id. Writing `data-oc-split-open` is the recommended way (the rail is right on first paint, no flash); a row without it still works, because `split.js` reads the state from the handle's server-rendered `aria-expanded` on load and after an htmx swap and saves nothing, but the open rail can flash before the script runs. A double-click that begins on a collapsed handle only reopens the rail; it does not reset the width. `split.js` saves `{panelId, open}` beside `widthPct`, keeps every row sharing one `data-oc-split` id in step on both, and fires `oconeco:layout-change` on `document` (panel.js and table-expand.js refit). Toggle with the button, Enter on the focused separator, the handle's chevron (or any click on the handle while collapsed), or `Alt+Backslash` (keymap id `split.rail`, typingGuard; apps that list keymap actions in a catalog add it there). Focus mode (`Ctrl+Shift+\`) hides the rail by its own rule and never reads or writes this state. The old per-app `MutationObserver` that mirrored a second row (CorpusMinder `forum-cols`) can be deleted. `handleRange(id, default, min, max)` renders the separator's `aria-valuemin`/`aria-valuemax` to match a row's `data-oc-split-min`/`-max`.
- **First paint:** add the `th:classappend` from the fragment comment to `<html>` (or `FrameState.htmlClass(panelStates)` from Kotlin) so `oc-frame-collapsed` renders before first paint with no flash and no `localStorage`.
- **Keys:** `Ctrl+\` and `Ctrl+Shift+\`, registered as `frame.sidebar` and `frame.focus`. An app with a keymap catalog (corpusminder's `KeymapActionCatalog`) lists both.
- **Auto focus (work triggers):** mark full-page detail links `data-frame-focus-on="drill"` (carries focus across that single navigation via one-shot `sessionStorage`; htmx `hx-get` links handled in place never trigger `drill`, pinned by `frame.spec.js`, oconeco-ui#223), mark in-page / HTMX row or tree-node triggers (or their `<tbody>`/list container) `data-frame-focus-on="select"`, and optionally mark editable workspace containers `data-frame-focus-on="work"`. Add `data-frame-no-focus` to inline checkboxes/actions that should not trigger focus. The header selector (`Auto: narrow` / `Auto: always` / `Auto: off`) saves per user (`off` = manual only, default; `narrow` = main `< 1100 px` at `lg+`; `always` = any `lg+` width). Leaving an auto entry suppresses auto entry for that page/list in `sessionStorage` for the browser session only.
- **List + details placement (oconeco-ui#273).** `oconeco/master-detail` (fragment comment has the row to copy; `master-detail.css`, `master-detail.js`, load after `split.js`): an `oconeco/split` row with `data-oc-md` whose rail is the details card. Side by side (`data-oc-md-placement="next-to"`, the default) only in focus mode at `xl` (80rem) and up, with split.js's handle for the width; otherwise, or with `below`, it stacks and the handle and `master-detail :: toggle(id)` are hidden. The toggle and `Alt+Shift+\` (`md.placement`, list it in an app keymap catalog) flip the row attribute only, so HTMX-loaded details stay. The toggle's label names the next action ("Details below list" / "Details next to list") and it carries no `aria-pressed`, so a screen reader hears one state, not two opposite ones. `split.js` re-measures whether the row is stacked (`data-oc-split-stacked`) when focus mode, the placement or the window width changes, so the handle's fold arrow hides and restores the details only while they are really side by side; a collapse saved earlier never hides them when stacked. Saved as `PanelState.placement` (`next-to`/`below`, null = `next-to`) under the row's split id, in the same store as `widthPct`; an app's panel-prefs save endpoint needs no change beyond using `PanelStateUpdate` (old serialized state without `placement` still reads).
- **Not touched:** below `lg` the drawer is unchanged; focus mode never rewrites the menu's own collapsed state or any panel's saved state (`data-focus-collapse` restores prior open/closed state on exit without saving).
- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Frame" section there: a note that the page's own menu has the collapse button, a header with `focusControls`, `data-frame-focus-on="drill"` / `"select"` triggers, a `data-focus-collapse` panel, and a `data-frame="details"` rail. `tests/js/fixtures/frame.html` shows the exact markup and `tests/js/specs/frame.spec.js` tests the behaviour; `docs/frame-196/` has the screenshots.

## Header pinning (oconeco-ui#197, an experiment)

Three ways to pin the 44px site header, selectable per user so the operator can compare them on real pages. **No app default changes until the operator picks one:** `HeaderPin.ALWAYS` (today's `sticky top-0`) stays the default everywhere.

| `data-header` | Label | Behaviour |
|---|---|---|
| `always` (or absent) | Always pinned | Today's header, untouched. The lib adds no rule for it. |
| `scroll` | Scrolls away | Never pinned. At `lg` (1024px) and up it is `position: static` and scrolls off with the page. Below `lg` it also scrolls off first, then slides back in (pinned at the top) as soon as the user scrolls up 8px or more, so the drawer menu button is always one small scroll up away. |
| `large` | Pinned on large | Pinned at `lg` and up (the app's own sticky). Below `lg` it slides away on the first scroll down and slides back on a scroll up. |

How it holds together: the header always keeps its slot in the page flow (it is `sticky`, never `fixed`) and is hidden with a transform, so nothing else moves: no layout jump, in-page anchors and `scroll-margin-top` keep working, and sticky table headers inside panels still stick to their panel. The slide is a 0.2s transform that is switched off under `prefers-reduced-motion` (hide and show are then instant). The script uses a passive scroll listener with `requestAnimationFrame` and an 8px same-direction threshold (a jittery finger does not flicker it), always shows the header at the top of the page, and keeps it shown while a text field in it has focus or a menu in it is open (`aria-expanded="true"` or `:popover-open`, which covers the drawer toggle). Focus arriving in a hidden header (Tab, or `/` to the omnibar) brings it back.

**An app adopts it in four steps:**

1. Add `data-site-header` to the site header element (keep its own `sticky top-0 z-*` classes; the lib CSS out-ranks them only in the variants that need it). Do not give the header an id-level `position` rule: it would beat the lib selectors.
2. Load `oconeco/css/header-pin.css` as a plain `<link>` (not inside a Tailwind `@layer`) and `oconeco/js/header-pin.js`, once, in the layout.
3. Render `<html th:attr="data-header=${headerPin.id}">` on every page, from `HeaderPin.resolve(savedRaw)` (a null, blank or foreign stored value gives `ALWAYS`, never an error). Without it the choice is lost on reload.
4. Next to the theme picker in the profile menu: `th:replace="~{oconeco/header-pin :: picker('header-pin', ${headerPins}, ${headerPin.id}, @{/settings/header-pin})}"` with `headerPins = HeaderPin.entries`, and a POST endpoint that reads the `headerPin` field and saves it with the user's other view prefs. The fragment applies the choice at once (no round trip) and fires `oconeco:header-pin` `{mode}`.

- **Tests:** `tests/js/specs/header-pin.spec.js` (fixture `tests/js/fixtures/header-pin.html`) scrolls down 600px and back up 50px for each variant at 390x844 and 1440x900 and asserts where the header is, plus no layout jump, the threshold, reduced motion, focus and open-menu locks, anchors, a sticky table header in a panel, and crossing `lg`. `tests/mobile` has an opt-in `header-pin:` check for an app's own pages; see `mobile-baseline.md`.
- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Header" section that renders the `oconeco/header-pin :: picker` fragment (all three variants selectable, current one checked) over a page tall enough to scroll 650px, so each variant can be tried. `tests/js/fixtures/header-pin.html` is the working demo of the markup and the page.

## Panel resize, band click and help (oconeco-ui#181)

- **Resize moves the content (and viewport-fit + vertical resize are on by default, oconeco-ui#272).** The panel body is a flex column with `resize-y overflow-auto` and `<section data-fit-viewport="true">` enabled by default in `oconeco/panel`. A table or list marks itself `data-fill` and takes the height the panel leaves (`oconeco/table` does, as a direct child of the body or of one `data-fill` wrapper); it scrolls inside, with its header row sticky and its pager in view. Avoid hardcoded small `boundedHeight(N)` values (such as `28`) on main tables. Opt out of vertical resize for fixed fact blocks or one-line forms by passing `resize-none` in `bodyClass` (and `panelfit(..., false)` when viewport-fit must be off). Dragging taller shows more rows and stops at the content's height (`panel.js` caps it at pointerdown; a saved height is not re-trimmed on load, since lazy content may not have arrived); shorter makes the table scroll. The height is saved with the other panel prefs (`PanelState.heightPx`). The body is `flex flex-col`: a `grid` in `bodyClass` overrides it (and opts out of fill); `block` does not, because Tailwind emits `.flex` after `.block`.
- **Band click folds.** A click anywhere on the header band folds or unfolds, except on `a, button, input, select, textarea, label, summary, [role=button], [contenteditable], [data-no-fold]`, inside a hover card, or a click that ends a text selection. The band has a pointer cursor and a hover tint; `aria-expanded` stays on the chevron button.
- **Help.** `panelhelp(id, title, titleAside, headerRight, bodyClass, body, cueClass, cues, level, defaultOpen, advanced, advancedCount, itemSingular, itemPlural, help)` is `panelnoun` plus a trailing `help`: a `com.oconeco.ui.panel.PanelHelp(text, keys, moreHref)` shown as a hover card on the title (hover, or focus and `i`; the title takes `tabindex=0`; never `title=`). `panelnoun` and everything above it keep their signatures and pass no help. Every panel should have one; there is no template lint in this repo yet, so a reviewer (or an app's own lint) checks for the gap.

## Panel options: `box(id, title, body, opts)` (oconeco-ui#344, UI-TPL-14)

The `panel` … `panelfit` chain grew one trailing argument per feature and ended at 16 positional arguments, so callers wrote runs of `null` / `false` and a swapped pair failed silently. New code calls the four-argument fragment instead; every older signature still renders exactly as before (a test compares the two outputs byte for byte).

```html
<th:block th:replace="~{oconeco/panel :: box('jobs', 'Jobs', ~{:: jobs-body}, ${ {open: false, headingLevel: 'h3', help: jobsHelp} })}"></th:block>
<!-- also needs a right-hand control, a title aside or cue chips: boxslots, same opts, three fragment slots after it -->
<th:block th:replace="~{oconeco/panel :: boxslots('jobs', 'Jobs', ~{:: jobs-body}, ${ {resizable: false} }, ~{:: jobs-right}, ~{:: jobs-aside}, null)}"></th:block>
```

- **`opts` is a map or nothing.** Pass an inline SpEL map, a `com.oconeco.ui.panel.PanelOptions` (a read-only `Map` of the options that were set), or `null` for every default. Write `${ {...} }` with a space after `${`: `${{` is Thymeleaf's conversion syntax, not a map. A map literal is SpEL, so it needs the Spring dialect (all four apps have it; the lib's own fragment tests now use `SpringTemplateEngine`). A plain-OGNL engine cannot read it.
- **Keys** (anything absent or null keeps the default every older overload used): `open` (first-sight state; a saved state wins; default true), `resizable` (false adds `resize-none`; default true), `fit` (false opts out of viewport-fit; default true), `headingLevel` (`h2` default to `h6`), `help` (`PanelHelp`), `bodyClass`, `cueClass`, `advanced`, `advancedCount`, `itemSingular`, `itemPlural`.
- **Why `boxslots` exists.** A fragment expression (`~{:: x}`) cannot sit inside a SpEL map, so `headerRight`, `titleAside` and `cues` are positional arguments of `boxslots(id, title, body, opts, headerRight, titleAside, cues)`; `box` is `boxslots` with those three null.
- **Typos fail CI.** An unknown key renders nothing different, so the template linter rule `panel-option-keys` (see the rules table below) rejects it with a did-you-mean. It reads only an inline map; a `PanelOptions` value is checked by the compiler.
- **Upgrading an app: the Settings and Filters cards need the Spring engine.** `settings.html` and `filters.html` now call `box` with an inline SpEL map, so a test that renders them with a plain `TemplateEngine` (OGNL) fails; switch it to `SpringTemplateEngine`. Running apps already use the Spring dialect.
- **`help` may be a Map.** Besides a `PanelHelp`, `help` can be a plain Map with `text`, `keys` and `moreHref`; missing keys read as null (fixed in PR #480, issue #458).
- **Migrating a caller.** Map the old positions by name: `panelfit(id, title, titleAside, headerRight, bodyClass, body, cueClass, cues, level, defaultOpen, advanced, advancedCount, itemSingular, itemPlural, help, fit)` becomes `boxslots(id, title, body, {bodyClass, cueClass, headingLevel: level, open: defaultOpen, advanced, advancedCount, itemSingular, itemPlural, help, fit}, headerRight, titleAside, cues)`. `bodyClass: 'resize-none'` can be written `resizable: false`. Done in the lib: `settings.html` (group panels) and `filters.html` (the Filters panel). App templates move at their own pace.
- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Panel options" section there with four panels: plain `box` with `null`, an `open: false` panel, an `h3` panel with `help`, and a `boxslots` panel with a header-right control. Tests: `PanelBoxFragmentTest`, `tests/templates/ratchet.test.mjs` (`panel-option-keys`).

## Empty cards and Basic / Advanced view (oconeco-ui#142, UI policy §5 "Detail pages")

Two page-level rules, both saved per user on the server (the `panelStates` map and the `oconeco-panel-prefs-url` endpoint; no localStorage).

**Empty cards start collapsed.** Pass `defaultOpen=false` when the panel has no rows, no text and only an add form. A saved open flag always wins, in both directions.

```html
<th:block th:replace="~{oconeco/panel :: panelopen('q-attachments', 'Attachments', null, null, null, ~{:: attachments-body},
                       null, null, 'h2', ${!attachments.isEmpty()})}"></th:block>
```

**Basic / Advanced.** Mark advanced panels with `panelview` (the same as `panelopen` plus `advanced` and `advancedCount`), and put one toggle in the page header. Load `oconeco/js/panel.js`, `keymap.js` and `oconeco/js/view-mode.js`.

```html
<!-- header: label "View", Basic | Advanced, key v -->
<th:block th:replace="~{oconeco/view-mode :: viewMode('question')}"></th:block>

<!-- an advanced panel; the last two arguments are advanced and its item count -->
<th:block th:replace="~{oconeco/panel :: panelview('q-cites', 'Citations', null, null, null, ~{:: cites-body},
                       null, null, 'h2', ${!cites.isEmpty()}, true, ${cites.size()})}"></th:block>
```

- **Where it is saved:** `PanelState.view` (`basic` or `advanced`) under the panel id `view-mode:<pageType>`; `PanelStateUpdate(panelId, view = ...)`, which `isValid` rejects for any other value. Every page type passed to `viewMode` has its own setting (D1); a viewer with nothing saved sees Basic (D2). An app's existing panel-prefs endpoint and store need no change beyond persisting the new field.
- **Never silent:** in Basic, `view-mode.js` shows "Advanced view: 2 citations" (each panel's count and its own singular/plural words; "1 citation" for one) as a button that switches to Advanced. A null `advancedCount` means "unknown", not "nothing": that panel still counts, as "1 more section" ("Advanced view: 2 citations \u00b7 1 more section"). Only a known zero is silent. The words come from the caller: `panelnoun(..., advanced, advancedCount, 'citation', 'citations')` (`panelview` is `panelnoun` with no words, which read "item" / "items"); nothing is guessed from the title, so "statuses" stays right.
- **Deep links:** a URL fragment (`#q-cites`) naming a hidden advanced panel, or an element inside one, shows Advanced for that visit only, whether the page loaded with it or an in-page link to it was clicked later (`hashchange`, or a click on a link to the hash already in the URL, which fires no `hashchange`) (the saved preference is untouched) and scrolls to it. Choosing Advanced afterwards saves it.
- **Key:** `v` registers through `keymap.js` as `view.toggle` (scope global, D3). An app's action catalog should list it so it stays remappable.
- **Known gap:** hiding is applied by `view-mode.js` on load and after each htmx swap, so an advanced panel can show for a frame in Basic. Server-side hiding is a follow-up.

## Source label (oconeco-ui#127)

The chip beside a setting that says where its effective value comes from. Built for the settings page of a forum that has sub-forums ([proposal](proposals/2026-12-02-workspace-settings.md)); it generalises the "from parent: X" note corpusminder #1789 shows for Purpose and search template.

```html
<th:block th:replace="~{oconeco/source-label :: sourceLabel(${row.source}, ${row.from}, ${row.off})}"></th:block>
```

| `source` | `off` | Renders |
|---|---|---|
| `'own'` | false/null | **set here** |
| `'own'` | true | **off here** (struck word and a cross glyph) |
| `'inherited'` | false/null | **from `<from>`** (dashed outline) |
| `'inherited'` | true | **off in `<from>`** |
| `null` or anything else | any | nothing |

- **A standard forum renders nothing.** The page passes `source = null` for every setting when the forum has no ancestors and no descendants (a leaf forum inside a workspace is *not* standard and needs its labels), so the plain list needs no `th:if` around the call.
- **`from` is resolved and read-checked by the server** ("workspace" or a forum label). `null` renders "a parent forum", the same hiding `describeInheritedForumDefaults` does for an ancestor the viewer cannot read. It is escaped text.
- **Display only.** Override and revert are separate buttons the page puts after the chip; the fragment never checks access.
- **Glyph and word on every state**, so none depends on colour. Neutral colours only: an off setting is not an error.
- CSS: `static/oconeco/css/source-label.css` (link it next to `display-taxonomy.css`). Test: `SourceLabelFragmentTest`.

## Cause pieces (oconeco-ui#145)

Display pieces of the cause-first differences view ([proposal](proposals/2026-12-04-cause-first-differences.md)): a list of causes, then one cause's samples and evidence, then every affected cell. The pages use `oconeco/table`, `mini-table` and `panel`; only these three small fragments are new. They are display only: the app computes ranking, shares and the unexplained remainder and passes them in.

```html
<th:block th:replace="~{oconeco/cause :: coverage(${explainedCells}, ${unexplainedCells})}"></th:block>
<th:block th:replace="~{oconeco/cause :: classChip(${row.causeClass})}"></th:block>
<th:block th:replace="~{oconeco/cause :: shareBar(${row.share}, ${row.causeClass})}"></th:block>
```

- `classChip`: `'consistency' | 'decision' | 'accepted' | 'unexplained'` (fand-app's four classes); anything else renders nothing. Glyph and word on every class; only `unexplained` takes the warn tone.
- `shareBar`: `share` is a fraction (0.426 prints "42.6%"); under 0.1% prints "<0.1%" with a 1px minimum bar; `null` prints "-".
- `coverage`: two cell counts. Zero unexplained still prints "0 unexplained"; a zero total prints "No differences.". The bar is `aria-hidden`; the sentence is the accessible value.
- CSS: `static/oconeco/css/cause.css` (link it next to `source-label.css`). Test: `CauseFragmentTest`.

## Themes (issue #7)

One shared set; the colours are in `themes.css`, nowhere else.

| Id | Label | Tier | Offered by |
|---|---|---|---|
| `charcoal` | Charcoal | supported | corpusminder (its default) |
| `ledger-green` | Ledger green | supported | fand-app (default) |
| `public-record-blue` | Public-record blue | supported | civicstrata (default) |
| `federal-teal` | Federal teal | supported | SAMlytics (default) |
| `slate-indigo` | Slate indigo | supported | spring-search-tempo (default) |
| `night` | Night (dark) | supported | every app |
| `high-contrast` | High contrast | supported | every app |
| `honey-gold` | Honey gold (the gold demo theme) | **experimental** | every app |
| `paper` | Paper (light menu) | **experimental** | every app |

**Supported** themes carry the contrast test and the corpusminder before/after screenshots.
**Experimental** themes show an "experimental" badge in the picker and are promoted at go-live;
they pass the same contrast test already. Anything else (corpusminder's other seven named themes,
the `System` choice) is no longer offered.

An app may hide only the experimental themes (a `hidden` entry naming the default, Night or High contrast is ignored: every app offers those three).

An app wires it in four steps:

1. `@import` `themes.css` in its Tailwind 4 entry CSS (`tailwind-4.md`).
2. Resolve once per request: `OconEcoThemes.resolve(savedId, appDefault, hidden)`. A null, retired,
   hidden or foreign id gives the app default without error. Render `<html th:attr="data-theme=${theme.id}">`.
3. In the profile menu: `th:replace="~{oconeco/theme-picker :: themePicker(${themes}, ${theme.id}, @{/settings/theme})}"`
   with `themes = OconEcoThemes.forApp(appDefault, hidden)`.
4. A POST endpoint reads the `theme` form field, checks it against `forApp(...)`, and saves it in
   the app's own `user_settings`.

`prefers-color-scheme` is not read by the lib: an app that wants "follow the system" for a user
with no saved choice picks `night` or its default in step 2.

Adding or changing a theme: edit `themes.css` and `OconEcoThemes` together. `ThemesCssContrastTest`
fails if the two disagree, a token is missing, or any text/background pair is under 4.5:1.

## In-place table (issue #8)

`TableModelBuilder.inPlace()` makes sort and pager links swap `#<tableId>-wrap` via htmx (with
`hx-push-url` and the `-loading` indicator). The controller must return `oconeco/table :: table`
only when `HX-Request` is set, `HX-Boosted` is not, and `HX-History-Restore-Request` is not (a history-cache-miss
restore also sends `HX-Request`, and a bare fragment there has no page chrome), and send
`Vary` on all three headers: call `TableFragmentRequest.wantsFragment(request, response)`. Limitation: a
filter form outside the wrapper (its `sort`/`size` inputs, engine chips) is not refreshed by the
swap; leave `inPlace` off on pages with one until that is done out-of-band. (`oconeco/filters` below is the exception: it reads sort/cols/size from the URL, so it can sit beside an in-place table.)

## One-line rows (UI policy §5, the default)

Every `oconeco/table` follows the policy's "rows are one line" rule. A table that truly can't,
opts out with a one-line reason:

```kotlin
TableModelBuilder("posts", "/posts")
    .primaryColumn("Title")                        // takes whatever width is left
    .column("linked", "Linked to", widthPercent = 25)
    .column("created", "Created", widthRem = 7)    // fixed width in rem
    .actionsColumnWidth(6)                         // fixed actions-column width in rem

TableModelBuilder("addresses", "/addresses")
    .wrapRows("each address is three lines and they are the point of the page")
```

`wrapRows(reason)` requires a non-blank reason. It renders the old wrapping table and writes the
reason to `data-wrap-rows-reason` on the `<table>`, so the exception shows in the page source.

What one-line rows do:

- The `<table>` is `width:100%` with auto layout. The primary column takes what is left (its
  `<th>` is `100% − sum(widthPercent)`, or `primaryColumnWidthPercent`); a `widthRem` column gets
  exactly that width; a `widthPercent` column its share; an unsized column fits its content up to
  its `maxWidthRem` (else 16rem), then cuts off. Cells of sized columns carry `max-width:0`, so content can't widen them.
  The last cell in a row (usually actions) doesn't wrap. If the unsized columns' content plus the
  fixed widths exceed the page, the table scrolls sideways as before; give those columns widths.
- Each cell's content sits in a one-line clip box (`truncate`, `max-height:1lh`, `min-width:0`
  on its children): cut off with "…", never wrapped. App markup that stacks lines (`<br/>`,
  `<div>`s) shows its first line only. The primary cell has two such lines when it has a search
  snippet (label line, snippet line). `maxWidthRem` caps the column instead of wrapping it.
- A clip box whose text really is cut off (wider or taller than its box) shows its fuller text, up
  to 400 characters then "…", in a hover card: after ~400ms of hover, or with `i` on the focused
  row (first cut-off cell). Stacked lines are joined with " · ". Short cells show nothing. It is
  one shared `popover` per table (`#<tableId>-clip-card`), driven by `hover-card.js` via
  `[data-hover-card-clip]`; never `title=`.
- The actions cell comes from the app's `actionsFragment`, so the lib doesn't wrap it; keep its
  content to glyph buttons that fit `actionsColumnWidth`.

## Row click, the leading glyph and the label link (UI policy §5)

Every `oconeco/table` row has one link (its label) and one expand behaviour (click, or the leading glyph):

```kotlin
TableModelBuilder("topics", "/topics")
    .entityIcon("topic")                 // the leading glyph (an oconeco/entity-icons name)
    .primaryColumn("Topic")

TableRow(id = q.id, primaryLabel = q.title, primaryHref = "/questions/${q.id}",
         entityIcon = "question")        // per-row override, for tables that mix kinds

TableModelBuilder("watchlist", "/watchlist")
    .detailsPanel("#details")            // workspace: a row click loads the panel
TableRow(..., panelHref = "/watchlist/${w.id}/panel")
```

- **Label = the only link; the leading glyph expands.** A row with a `primaryHref` renders its label
  as a real `<a data-row-link>` (Ctrl/middle-click opens a new tab). The type glyph is a
  `<button data-table-expand-toggle aria-expanded>` (with `aria-controls` the detail row, for `expandable()`)
  that toggles the row, or loads the panel in a `detailsPanel` table. No `entityIcon` anywhere falls
  back to `expand` (maximize icon). A table with no expansion (`wrapRows`) shows the glyph as decoration.
  There is no chevron column and `columnCount` no longer counts one; an open row gets
  `aria-expanded="true"` plus a left accent border and raised background.
- **Click anywhere else** (not on a link, button, field, label, htmx trigger, popover, or
  `[data-no-row-expand]`; not a click that ends a text selection) does what
  `TableModel.expandMode` says, written as `data-table-expand` on the `<table>`:
  - `inline`, every one-line table: the row expands in place, each cell showing its full text
    (a cell taller than about half its panel scrolls inside itself, `--oc-row-max`). No detail
    row needed. A row with nothing cut off has nothing to expand: it draws no expand cue and a
    click on it does nothing (`data-expandable="false"`, set by `table-expand.js` from layout).
  - `kit`, `expandable()`: the detail row opens as before, and the row's cells un-clip too.
  - `panel`, `detailsPanel(target)`: `htmx.ajax('GET', panelHref, {target, swap: 'innerHTML'})`;
    the loaded row gets `aria-current="true"`. Can't be combined with `expandable()`.
  - none: a `wrapRows(reason)` table without a detail row (its rows already show everything),
    or a table with `detailRowFragment(...)` but no `expandable()`: that is a page whose own
    script expands rows, so the lib leaves its clicks and keys alone. `expandable()` opts it in.
  One row open at a time; Esc collapses.
- **No "Show all" overlay** (retired, oconeco-ui#181): the expanded row already shows the full
  text, so there is no button and no `<dialog>`. `o` opens the expanded (else focused) row's
  detail link, the same link as Enter.
- **Keys** (all through `keymap.js`): `j`/`k` or arrows move the row cursor, Enter opens the label
  link, Space or Enter on the focused glyph button expands, `e`/F2 expands (or loads the panel), `o` opens the detail link, Esc collapses. `x` is still the
  bulk-select toggle (`bulk-select-kit.js`): policy §5 gives `x` to expansion, and that clash
  is still open.
- **Several tables on one page** (issue #162): with no table focused, `j`/`k` (not the arrows, which
  keep scrolling) start on the first visible row of the table named by `data-default-table="<table id>"`
  on any element (put it on `<main>`), else the first visible table. At a table's last row `j` continues
  on the next visible table's first row and `k` at the first row goes back; `data-cursor-wrap="stop"` on
  a `<table>` opts that table out (the cursor stays at its edge). Tables inside a folded panel are
  skipped. From a panel with no table (issue #506), `j` enters the first visible row of the next table down and `k` the last row of the table above, nothing that way: no move; with exactly one visible table on the page, `j`/`k` from such a panel enter its first row whichever side it is on. Enter, `e` and `o` still act only on a focused row. Rows show a focus outline (shape, not
  colour). A one-table page is unchanged. Demo: `tests/js/fixtures/multi-table.html` (the lib has no
  ui-kit page; add two tables in two panels to each app's `/admin/ui-kit`).
- **Pager** (issue #193, `oconeco/table :: pager`, wired in `table-expand.js`): each bar carries `data-pager-bar`, `data-page` / `data-pages` and link templates (`TablePage.pageHrefTemplate` / `sizeHrefTemplate`, with `__PAGE__` / `__SIZE__` tokens) so the page box, the bottom bar's `Rows` select and the keys keep every filter, sort and `cols` param. In-place tables swap via `htmx.ajax` with the bar as source (so `hx-push-url` / `hx-indicator` on the bar apply); others do a plain GET. A `Rows` change fires `oconeco:page-size-change` on `document`; `view-prefs-toolbar.js` saves the view as shown (the Save button's payload with the new size) when the page has a toolbar. Keys (scope `table`): `table-pager.prev` `[`, `table-pager.next` `]`, `table-pager.go` Enter (inside the page box only). An app's action catalog should list the three ids to keep them remappable; an app that hand-wires `[`/`]` on a page with an `oconeco/table` should drop that wiring.
- **Panel keys** (scope `panel`, `panel.js`): `panel.next` Shift+J, `panel.prev` Shift+K (focus the next
  or previous rendered panel's chevron button and scroll it into view), `panel.fold` `z` (fold or unfold
  the panel holding focus, or the one last reached). Shift+J/K was picked over `]p`/`[p` so no sequence
  begins with the pager's `]`/`[`. `j`/`k` from a panel header enter that panel's first visible table
  (ahead of `data-default-table`); on a folded panel's header they do nothing (decided in #164: no
  surprise unfold, no jump to another panel). `z` unfolds, then `j` enters. An app's action catalog should list the three ids
  (`KeymapScope.PANEL`) to keep them remappable.
- Events: `table:expand`, `table:collapse`, `table:collapse-blocked` and `table:panel` bubble from the row.
- **Unsaved edits in expanded rows** (`table-expand.js`, issue #331): `Esc` inside a typing target blurs it first; `Esc`, `e` and `F2` refuse to collapse a row with unsaved user edits (dispatching `table:collapse-blocked` and announcing via toast / ARIA-live). Native controls count as edited after a user `input`/`change` event, and CorpusMinder's `sayt-combobox` is handled via its bubbling `sayt:select` / `sayt:clear` events; untouched JS-populated fields stay clean. **Widget contract:** any custom widget that sets `.value` itself in response to user action must dispatch a bubbling `change` event on the control, or set `data-dirty="true"` on the widget or detail row, so keyboard collapse guards keep the row open. **Saved signal (issue #356):** a save that leaves the form in place (`hx-swap="none"`, a `fetch` save) must dispatch a bubbling `table-expand:saved` event on the form, the detail row, the data row or any element in them (not from a table nested in the row). Pass `detail.snapshot`, taken with `tableExpand.snapshot(form)` when the request is sent: a Map from each enabled control of that form (named or not, such as a picker's display box) and contenteditable to its state then. A control owned by another form (`form="..."`) is left out, because this save did not save it; only a picker's display box next to a hidden id this form owns is kept. Each control in the snapshot takes that state as its baseline and counts as clean only if it still equals it, so text typed while the request ran keeps the row locked. Controls not in the snapshot (another form, disabled, added later) keep baseline and edited mark; no value, tick or selection ever changes. It is keyed by element, so repeated names and several forms in one row cannot mix. Without a snapshot, text fields, checkboxes and selects compare to their native defaults (sync `defaultValue` / `defaultChecked` / `defaultSelected` yourself), and hidden inputs and contenteditables take their current state as baseline, which is only safe if the user cannot edit during the save. A page that set `data-dirty="true"` must remove it itself.

  ```js
  // hx-swap="none" save: snapshot the controls when the request is sent, announce it on success.
  var snap;
  form.addEventListener('htmx:beforeRequest', function () { snap = tableExpand.snapshot(form); });
  form.addEventListener('htmx:afterRequest', function (e) {
      if (!e.detail.successful) return;
      form.dispatchEvent(new CustomEvent('table-expand:saved', { bubbles: true, detail: { snapshot: snap } }));
  });
  ```

  **Reset:** inside an expandable table, a native `form.reset()` puts hidden inputs back to the value recorded when the row loaded (browsers leave them alone) and clears the edited flags, so a reset row counts as clean. A picker's display box owned by another form (`form="..."`) is put back too (after a saved snapshot, the saved text), keeping box and id in step; other controls of another form, hidden inputs included, are untouched. Forms outside expandable tables reset exactly as the browser does. **Focus after Esc:** when `Esc` blurs a field and focus would drop to the page body, focus returns to the row being edited so `j`/`k` continue from it.

## Forms and autosave certainty (oconeco-ui#262, UI policy section 6)

Form layout and the save-state helpers that go with `oconeco/field`. Load `css/forms.css` after `field.css`; load the scripts you need once in the layout (all are guarded against double loading and use delegated listeners on `document`, so htmx-swapped forms need no re-init).

- **Grid** (`css/forms.css`): `<div class="ui-form-grid">` around the `oconeco/field` fragments. Two columns from 48rem, one below; `ui-field-wide` on a field spans both. Each grid field reserves one line for its inline error so the page never jumps.
- **Validation** (`js/form-validate.js`): `<form data-form-validate>` plus `<div th:replace="~{oconeco/form-kit :: formSummary()}"></div>` as the first child. Uses the browser's Constraint Validation API (`required`, `type`, `min`, `pattern`, `setCustomValidity`), so no rule is duplicated in JS; `data-error-message` on a field overrides the browser wording. It sets `novalidate` itself. Blur and submit validate; submit stops an invalid form before htmx sees it; the banner shows at 2+ failures only. A server-rendered `th:errors` line is replaced by the client message for that field. API: `window.formValidate.validateField / validateForm / clear`.
- **Dirty guard** (`js/dirty-guard.js`): `<form data-dirty-guard>` (the value, if given, is the boosted-link warning text). `beforeunload` covers tab close, reload and ordinary links; a boosted htmx click asks with `window.confirm`. Back/Forward through the browser history cache cannot be intercepted. **Native submit (issue #428):** the submit's own `beforeunload` is let through and uses up the "submitting" mark, so after Stop a later leave warns again without another edit; forms that submit to another tab or frame (`target`, `formtarget`, compared case-insensitively) are never marked; `_self`, an empty target, `_top` or `_parent` (navigating the top or parent window unloads this frame too), and the window's own name count as this page, and a submit button's `formtarget` overrides the form's `target`. If the page really left (`pagehide`) and the browser later restores it (back/forward cache, or a history reload that restores typed values, remembered in `sessionStorage`), the form is re-baselined to the restored values, so Back after a save does not warn. **Limit:** the page cannot see the server's answer to a native submit, so a submit the server rejected with an error page also counts as sent; a server that needs the guard on that page sets `data-dirty-start` on the error form it returns. Exclude controls with `data-dirty-ignore`. The form carries `data-dirty="true"` while dirty. An htmx submit snapshots the form when the request starts: while it runs the form warns if it differs from what was sent, on success that snapshot becomes the baseline (text typed during a slow save stays dirty), on failure the old baseline stays. **Limit:** dirty means "differs from the values first shown", so a form the server sends back with errors as a normal 200 page counts as clean. Opt in with a server-set `data-dirty-start` on the form to count it as dirty from the start, until it is saved or `markClean` is called. API: `window.dirtyGuard.isDirty / anyDirty / markClean`.
- **Save status** (`js/save-status.js`): wrap the field in `<div id="f-name" data-autosave>` (the id is required: the PATCH usually swaps the wrapper, and the id finds the new slot) and put `<span th:replace="~{oconeco/form-kit :: saveStatus('name')}"></span>` inside it. Any htmx request fired from inside the wrapper drives the slot: Saving… → Saved ✓ (empty again after 3 s; `data-save-status-hide="ms"` on the slot changes it) or Save failed — Retry; 422 and 400 give Not saved with no Retry. Retry replays the request with `htmx.ajax`. **One field per wrapper** when the save replaces the wrapper (`hx-swap="outerHTML"`): the reply replaces a sibling's typed value anyway. Several fields may share a wrapper only if it stays in place (`hx-swap="none"`, or an `hx-target` inside it) and need different `name` values, because a re-rendered field is recognised by its name (otherwise give each its own wrapper); then Saving shows while any of them runs, and one field's failure is not hidden by another's success. For a save that does not use htmx: `window.saveStatus.set(slot, 'saving' | 'saved' | 'failed' | 'invalid' | 'idle', { onRetry })`.
- **Which error shows, this or the panel card?** A field save that fails shows only the status slot here. A panel, table or fragment that fails to load shows only the `htmx-resilience.js` error card (oconeco-ui#264). `save-status.js` puts `data-no-error-card` on every `[data-autosave]` wrapper, the opt-out the card already honours, so they never both show. Do not add a second panel-level error card for a field.
- **Tests:** `tests/js/specs/forms.spec.js` (fixtures `forms.html`, `save-status.html`; runs on all three htmx builds) covers the grid collapse, blur and submit validation, the summary threshold, the dirty guard and every save-status transition. `FormKitFragmentTest` renders the two fragments. **ui-kit:** add a "Forms" section with a grid form, a two-error submit and an autosaved field pointed at a slow and a failing endpoint.

## Field fragments (issue #136, UI policy section 6)

`templates/oconeco/field.html` is the one form-input and read-mode component; styles are `static/oconeco/css/field.css` (plain CSS on the theme tokens; link it after the app stylesheet). `com.oconeco.ui.field.SelectOption(value, label, description?)` feeds the selects; `UiTone.badge(...)` turns a tone word (`ok`, `warn`, `bad`, `info`, `neutral`, or a legacy `badge bg-danger`) into badge classes. The signature list is at the top of the template.

- **One fragment per control, optional arguments passed as `null`.** Thymeleaf resolves `th:fragment` by name alone and rejects a call with the wrong argument count, so SAMlytics' `fieldTextP`/`Autofocus`/`ReadonlyConditional` variants are not carried over: use `fieldText(name, label, required, placeholder, readonly, autofocus)` and `fieldTextarea(name, label, rows, required, placeholder)`.
- **Moving from the SAMlytics copy:** change the prefix `ui/field` to `oconeco/field`; call sites of `fieldText`, `fieldTextarea` and the three folded variants also gain their `null` arguments. `fieldSelect` (entity-typed search-as-you-type) is not here yet.
- **Bound fragments need `<form th:object="${form}">`**; unbound `*Plain` fragments are for GET filter boxes. Locked fields use `readonly`, never `disabled`, so the value still posts.
- **Read mode** goes inside a `<dl>`: an empty value shows a muted dash, `0` and `false` are values, text is always escaped.
- **Not in this slice:** edit-in-place and the 409 conflict display (waiting on the PATCH-field endpoint, corpusminder-spring#1324). The saving/saved/retry slot now exists on its own: see "Forms and autosave certainty" above.
- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Fields" section there that calls each group once, plus a bound input with an error (put a `BindingResult` error on one property) and a read-mode `<dl>` with a null and a `0`. `FieldFragmentTest` and `test/field-callers.html` show the exact calls.

## Visibility glyph (oconeco-ui#166, UI policy §5 "Visibility glyph")

`templates/oconeco/visibility.html` renders one compact lock (private, purple `--vis-private`) or globe (public, plain ink) for a table or tree-table cell; `Cell.visibility(state)` wraps it as a fragment cell. Pass the enum's `name`; matching ignores case and padding.

```kotlin
.column("vis", "Vis", title = "Visibility", widthRem = 4, chooserLabel = "Visibility")
// per row:
cells = mapOf("vis" to Cell.visibility(forum.visibility.name))
```

- **Colour:** `--vis-private` is defined in every theme in `themes.css` and mapped as `--color-vis-private`; an app that copies the `@theme inline` block adds the one line `--color-vis-private: var(--vis-private);`. `ThemesCssContrastTest` checks it at 4.5:1 on every surface.
- **New state:** add one `th:case` line in `visibility.html` (key, label, colour utility, an `entity-icons` name; add the icon there if needed). An unknown or new enum value shows its raw name in muted text; null/blank renders blank (UI-TBL-10).
- **ui-kit:** the lib has no ui-kit page. Add a "Visibility" row to each app's `/admin/ui-kit` that calls `oconeco/visibility :: glyph('PRIVATE')`, `'PUBLIC'` and `'UNLISTED'` (the unknown case). `VisibilityGlyphFragmentTest` and `test/visibility-callers.html` show the exact calls.

## Blank empty cells, formatted hover cards, primary-column help & Owner glyph (oconeco-ui#305)

Follow-up to `oconeco-ui#304` (`UI-TBL-10`, `UI-TBL-11`, `UI-TBL-64`, `UI-GEN-06`, `UI-COL-11`):

- **Blank `EMPTY` cells (`UI-TBL-10`):** `oconeco/table.html` and `oconeco/mini-table.html` render `Cell.empty()` genuinely blank (no `&mdash;` filler). Keep muted `.cell-empty` (~25% opacity) only on real numeric `0` via `Cell.number(0)`.
- **Formatted hover cards (`HoverCardHtml.of(...)`, `UI-GEN-06`):** `com.oconeco.ui.table.HoverCardHtml.of(heading, body, items, shortcut, linkText, linkHref)` escapes all text, filters unsafe hrefs, and outputs token-styled HTML for native `popover` hover cards:
  - **Primary-column header help (`UI-TBL-11`):** `.primaryColumn(label, sortKey, title = ..., helpHtml = HoverCardHtml.of(...))` renders a header hover card (`<tableId>-colhelp-primary`) on the focusable sort link or `tabindex="0"` span (never `<th>`).
  - **Column headers:** `.column(..., title = ..., helpHtml = HoverCardHtml.of(...))` renders `helpHtml` when set, else plain escaped `title`.
  - **Glyph cells & badges:** `Cell.glyph(key, label, colorToken, icon, hoverHtml = ...)` routes through `oconeco/glyph :: rich(..., ${cell.hoverHtml})` so arbitrary HTML never enters a Thymeleaf string literal; `Cell.badge(..., hoverHtml = ...)` renders a native `popover` hover card with no `title=`.
- **Owner glyph (`Cell.owner`, `OwnerKind`, `UI-TBL-64`):**
  ```kotlin
  .column("owner", "Owner", sortable = true, widthRem = 4)
  // per row:
  cells = mapOf("owner" to Cell.owner(OwnerKind.BOT, "api-client-9", "Nightly crawl key"))
  ```
  - Kinds: `OwnerKind.HUMAN` (`user` icon, `--owner-human`), `OwnerKind.BOT` (`bot` icon, `--owner-bot`), `OwnerKind.SHARED` (`member` icon, `--owner-shared`); string overload `Cell.owner(kindKey, name, detail)` maps `"human"`/`"user"`, `"bot"`/`"system"`/`"api_client"`/`"service"`, `"shared"`/`"unowned"`. Also adds `key` (`key-round`) to `oconeco/entity-icons.html`.
  - Tokens `--owner-human`, `--owner-bot`, `--owner-shared` are defined in every theme of `themes.css`, mapped as `--color-owner-*` in `@theme inline`, and contrast-tested at ≥ 4.5:1 on every surface by `ThemesCssContrastTest`.
  - **ui-kit:** add an "Owner glyphs & formatted hover cards" row to each app's `/admin/ui-kit` calling `Cell.owner(OwnerKind.HUMAN, "sean")`, `Cell.owner(OwnerKind.BOT, "api-client-9", "Scheduled crawl key")`, `Cell.owner(OwnerKind.SHARED)`, and a `Cell.badge(..., hoverHtml = HoverCardHtml.of(...))` example.

## Record kinds: one colour and one icon per kind of record (oconeco-ui#234)

Every kind of record an app lists (forum, corpus, topic ...) has one colour pair and one small icon, defined once here and used everywhere: the command palette (rows and group headers), table cells, badges, links. Operator 2026-12-10: "color code result types (and cminder 'things' in general)".

**The 15 kinds, in two families that read apart without a header** (same split as the palette's Places and Content tabs, oconeco-ui#232):

| Family | Look | Kinds (key → icon) |
|---|---|---|
| **Places** (containers you go to) | cool hues (teal to indigo), square-ish chip | `forum` (messages), `corpus` (library), `topic` (hash), `hierarchy` (network; "Concept hierarchy"), `desk` (briefcase; "Swarm desk"), `collection` (layers), `vocabulary` (open book) |
| **Content** (what you read or work on) | warm hues (gold, red, magenta, purple), pill chip | `document` (files), `question` (circle-help), `answer` (reply), `comment` (speech bubble), `item` (clipboard list), `concept` (lightbulb; "Concept node"), `term` (letter T), `web` (link) |

Colour is never the only signal: every chip also has the icon, the label (visible, or in a hover card / sr-only text) and, for family, the corner shape. `web` is a link icon, not a globe, because the globe already means "public" (visibility glyph).

- **Tokens:** `--kind-<key>` (text and icon) and `--kind-<key>-bg` (chip fill) for each key, in every theme of `themes.css` (the three value sets: the shared light block, `night`, `high-contrast`), mapped as `--color-kind-<key>` and `--color-kind-<key>-bg` so Tailwind has `text-kind-forum` and `bg-kind-forum-bg`. An app that copies the `@theme inline` block adds the 30 mapping lines. `ThemesCssContrastTest` holds every text on every page surface and on its own fill to 4.5:1 in every theme. These are *record* kinds; the older `--type-*` tokens (`ContentTypeGlyphs`) colour a *document's* content type (PDF, email) and are unchanged.
- **Load it:** `<link rel="stylesheet" href="/oconeco/css/type-chip.css">` after `themes.css`, and `<script src="/oconeco/js/type-chip.js" defer></script>` before `command-palette.js` where the palette runs (the palette uses it when present and draws nothing extra when not).
- **Server side (Kotlin / Thymeleaf):** `Cell.recordKind(type)` is a chip cell (icon + label); `Cell.recordKind(type, iconOnly = true)` is the narrow glyph cell (icon in the kind colour, label in a hover card). In a plain template: `<span th:replace="~{oconeco/type-chip :: chip('forum', 'Forum', 'place', 'forum')}"></span>`, or `bare(...)` for icon and label with no fill (group headers, inline links). `RecordKinds.forKey(key, aliases)` returns the label, family and icon to pass.
- **Client side:** `OconecoTypeChip.chip(key, { aliases, bare, iconOnly, silent, label })` returns the chip element (or `null` for a key that is not a kind, unless `neutral: true`); `OconecoTypeChip.resolve(key, aliases)` and `keyOf(row, aliases)` look a key up.
- **Command palette:** a result row whose `type` (or `kind`) is a kind gets a leading icon in the kind colour; a group header whose key is a kind (`forum`, `question`, `web` ...) gets the icon and the colour, between the chevron and the label. Rows and headers with no known kind are unchanged, so an older server shows no difference. The palette never reorders or regroups because of it.

**How an app maps its own kinds to the tokens.** The kind list is the lib's; the names are the app's. corpusminder's `type` keys already match (`concept_node`, `concept_hierarchy`, `swarm_desk` and `web_result` are built-in spellings). An app with other words maps them once, server side, and passes the map wherever it builds a chip:

```kotlin
val APP_KINDS = mapOf("thread" to "topic", "task" to "item", "glossary_term" to "term")
Cell.recordKind(row.type, APP_KINDS)            // table cell
RecordKinds.forKey(row.type, APP_KINDS)         // label, family, icon for a template
```

For the palette, put the same map on the input: `data-omnibar-kind-aliases='{"thread":"topic","task":"item"}'`. A key nobody maps shows a neutral dashed chip with its raw name (`Cell.recordKind("Podcast")`), never blank. Keys match case-insensitively with spaces and dashes folded to `_`.

**Adding a kind** (rare; the list is deliberately small): one `k(...)` line in `RecordKinds.kt`, the same entry in `js/type-chip.js`, an icon `th:case` in `entity-icons.html` (the JS holds a copy of its markup), one `--kind-<key>` and `--kind-<key>-bg` pair in each of the three value sets of `themes.css` plus their two `@theme` lines, and one rule in `type-chip.css`. `tests/js/type-chip.test.js` and `ThemesCssContrastTest` fail until all of them agree. Pick the hue from the family's band (Places 160°–260°, Content 290°–65°).

- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Record kinds" section there with two rows (Places, Content) of `Cell.recordKind(key)` for all 15 keys, a row of the same with `iconOnly = true`, one `bare` chip, and one unknown key (`Podcast`) for the neutral case; view it in the three supported themes. `TypeChipFragmentTest` and `test/type-chip-callers.html` show the exact calls, and `tests/js/fixtures/type-chip.html` renders the same grid for a visual check (`docs/evidence/iss-234/chips-three-themes.png`).

## Template & UI policy AST linter (`tests/templates/check.mjs`, oconeco-ui#160, #265)

`tests/templates/check.mjs` is the shared `parse5`-based HTML/Thymeleaf AST (and JS) linter (Node 22; single dependency `parse5`). It supports both **full-tree checks** and **`--base <git-ref>` diff-scoped ratcheting** so the four Spring Boot apps (`corpusminder`, `fand-app`, `SAMlytics`, `civicstrata`) can block new UI-policy drift on added/modified lines without cleaning up untouched legacy templates first.

### Rules enforced (`--list-rules`)

| Rule ID | Policy | What it flags | Exemptions / opt-out |
|---|---|---|---|
| `whitespace-pre-children` | `UI-DET-15` (#160) | `whitespace-pre*` (`class`, `th:class*`, `th:attr*`, or `white-space: pre*` in `style`) on an element that contains child tags (including `<th:block>`) | `<pre>`, `data-allow-pre-children="<reason>"`, or inline `ui-lint-ignore` |
| `no-title-attr` | `UI-GEN-06` | Native `title=` / `th:title=` / `th:attr="...title=..."` (and JS `.setAttribute('title', ...)`) instead of `oconeco/hover-card` | `<title>` and `<abbr>` elements only |
| `no-thyme-if-replace-combo` | `UI-TPL` | `th:if` or `th:unless` combined with `th:replace` on the same element (Thymeleaf runs `th:replace` first, silently ignoring the condition) | Split onto an outer `<th:block th:if="...">`, or use `th:insert` |
| `a11y-button-name` | `UI-GEN-05` | `<button>` with no accessible name (e.g. icon-only `<svg>` or bare glyph `×` with no label) | Visible text, `aria-label` / `th:aria-label`, `aria-labelledby`, `th:attr="...aria-label=..."`, `.sr-only` text, `th:text`, `<svg><title>`, `<img alt>`, `th:replace`, or `aria-hidden="true"` |
| `no-interactive-in-tooltip` | `UI-GEN-06` | Interactive elements (`<a>`, `<button>`, visible `<input>`, `<select>`, `<textarea>`, `tabindex>=0`) inside `role="tooltip"` | Change the interactive popover container to `role="group"` with `aria-label` |
| `no-native-confirm` | `UI-FRS-03` | `hx-confirm` / `data-hx-confirm` / `th:hx-confirm`, and `confirm()` / `alert()` (bare or `window.`/`globalThis.`/`self.`) in inline `on*` handlers, inline `<script>`, and `.js`/`.mjs` files (method calls, definitions, comments, and strings are skipped) | Soft delete + Undo toast, or native `<dialog>`; use `// ui-lint-ignore: no-native-confirm <reason>` for a file-local helper |
| `no-literal-colour` | `UI-COL-01` (#245) | Literal Tailwind palette classes (`bg-white`, `text-gray-*`, `bg-indigo-*`, `text-red-*`, etc. — ported from `NoLiteralPaletteClassesTest.kt`) in HTML and JS, plus `dark:*` variants in HTML class attributes | Theme tokens (`bg-surface`, `text-ink`, `bg-ok-soft`, `hover:bg-ink/10`), black opacity scrims (`bg-black/40`) |
| `no-hand-filter-form` | `UI-FLT-01` (#365) | `<form method="get">` (or `hx-get`) holding a `<select>` or visible `<input>` outside `oconeco/filters :: panel` | `data-filters-form` (the shared panel), `data-not-filter-form="<reason>"` for a non-filter GET form, `th:replace`/`th:insert`, forms with a `<textarea>`/password/file input, POST forms; the lib's `filters`, `table-search` and `mini-table` templates |
| `no-raw-button` | `UI-DET-07` (#365) | `<button>` carrying inline padding (`p-*`/`px-*`/`py-*`) plus a border (`border`, `border-*`) or a solid fill (`bg-accent`, `bg-bad`, ...) and no `btn-*` class | `oconeco/button` (`btn-primary\|secondary\|danger\|quiet`), `aria-pressed` state pills, `role="tab"`/`menuitem`/`switch`, padding-only icon toggles, `th:replace`; `// ui-lint-ignore` for a tiny in-context chip |
| `no-plain-post-row-form` | `UI-FRS-02` (P6, #365) | `<form method="post">` without `hx-post`, `hx-put`, `hx-patch` or `hx-delete` (plain, `data-`, `th:`, `th:data-`, or inside `th:attr`/`th:attrappend`/`th:attrprepend`) inside a `<td>` or an element with class `row-actions` / attribute `data-row-actions` (a full-page reload instead of an in-place swap) | any of the four verbs, e.g. `hx-post` / `th:attr="hx-delete=..."`; `<!-- ui-lint-ignore: no-plain-post-row-form <reason> -->` for a real navigation such as a file download |
| `panel-option-keys` | `UI-TPL-14` (#344) | An unknown key in the inline `opts` map (4th argument) of `oconeco/panel :: box(...)` / `boxslots(...)`, in `th:replace` / `th:insert` / `th:include`; and an `opts` written `#{...}`, which Thymeleaf reads as a message key | A variable or `PanelOptions` value (nothing to read), `null`, or inline `<!-- ui-lint-ignore: panel-option-keys <reason> -->` |

### CLI usage, ignore markers, and allowlists

- **Full-tree run:** `node oconeco-ui/tests/templates/check.mjs src/main/resources/templates src/main/resources/static/js`
- **Diff-scoped ratchet (PR / local):** `node oconeco-ui/tests/templates/check.mjs --base origin/main src/main/resources/templates src/main/resources/static/js`
  - Uses `git merge-base <ref> HEAD` (falling back to `<ref>` in shallow clones) so upstream commits on `main` are never blamed on a feature branch. Untracked files are also checked locally before `git add`.
  - Use `--files <path...>` (or positional paths), `--allowlist <file>`, `--rules <r1,r2>`, or `--exclude-rules <r1,r2>`.
  - Output: one `file:line: [rule-id] <detail>; <fix hint>` line per violation. Exit `0` when clean, `1` on violations, `2` on usage/git error.
- **Inline opt-out (reason required):**
  - HTML (same line or immediately preceding line): `<!-- ui-lint-ignore: no-title-attr iframe requires native title -->`
  - JS: `// ui-lint-ignore: no-literal-colour canvas export backdrop`
  - Omitting the reason still fails with `(ui-lint-ignore needs a reason)`.
- **Allowlist file (`--allowlist <file>`):** one glob or path per line (`#` comments allowed), optionally scoped to specific rules with `:rule1,rule2` (e.g. `src/main/resources/templates/admin/ui-kit.html:no-literal-colour`).
- **GitHub Actions CI snippet for downstream Spring Boot apps** (pinning `oconeco-ui/` as a submodule):

```yaml
  ui-lint-ratchet:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
        with:
          submodules: true
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
          cache: npm
          cache-dependency-path: oconeco-ui/tests/templates/package-lock.json
      - run: npm --prefix oconeco-ui/tests/templates ci
      - name: UI template & JS diff ratchet
        run: >
          node oconeco-ui/tests/templates/check.mjs
          --base "origin/${{ github.base_ref || 'main' }}"
          src/main/resources/templates
          src/main/resources/static/js
```

- **Self-test** (CI job `templates`): `cd tests/templates && npm ci && npm test` runs `selftest.test.mjs`, `ratchet.test.mjs`, `ui-lint-metrics.test.mjs`, `template-edit-reminder.test.mjs`, and `rules-index.test.mjs`; PRs also run `check.mjs --base` over `oconeco-ui-lib` templates and JS.
- **Coexistence with `scripts/ui-lint-metrics.sh`:** the Perl baseline ratchet in `scripts/ui-lint-metrics.sh` stays untouched until `check.mjs` reaches full metric parity so existing app baselines never shift silently.

## Template guardrails: edit-reminder hook and shared UI lint ratchets (oconeco-ui#282)

Legacy pages still carry old markup beside migrated fragments, so workers editing a template tend to copy nearby violations unless reminded at edit time and ratcheted in CI.

### 1. Claude Code template-edit reminder hook (`skill/hooks/template-edit-reminder.sh`)

`scripts/sync-skill.sh` copies `skill/hooks/template-edit-reminder.sh` into `~/.claude/skills/oconeco-web-ui/hooks/template-edit-reminder.sh` alongside `reference/rules-index.md`, so the same hook is present on the host and inside swarm worker containers. When registered on `Edit|MultiEdit|Write`, it inspects `tool_input.file_path` (or `edits[].file_path`) and fires only on paths matching `templates/**/*.html` (e.g. `src/main/resources/templates/fragments/forum-inputs-table.html` or `templates/pages/home.html`). It emits `hookSpecificOutput.additionalContext` containing a 16-line card generated from the `<!-- card: ... -->` anchors in `reference/rules-index.md` (checked against `skill/SKILL.md`'s `## Top rules most often broken` block by `template-edit-reminder.sh --check` in CI).

- **Runner / per-user registration (`~/.claude/settings.json`)** — use `$HOME` (never a hardcoded `/home/<user>` path) so both the host and swarm containers (`/home/sandbox/.claude/...`) resolve the copied skill directory:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|MultiEdit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "[ -x \"$HOME/.claude/skills/oconeco-web-ui/hooks/template-edit-reminder.sh\" ] && \"$HOME/.claude/skills/oconeco-web-ui/hooks/template-edit-reminder.sh\" || true",
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

- **Per-app registration (`.claude/settings.json` in an app pinning the `oconeco-ui/` submodule):**

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|MultiEdit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "[ -x \"$CLAUDE_PROJECT_DIR/oconeco-ui/skill/hooks/template-edit-reminder.sh\" ] && \"$CLAUDE_PROJECT_DIR/oconeco-ui/skill/hooks/template-edit-reminder.sh\" || true",
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

- **Opt out / diagnostics:** `OCONECO_UI_REMINDER=0` disables the hook; `--card` prints the plain-text card; `--check` verifies zero drift between `rules-index.md` and `SKILL.md`.

### 2. Shared UI lint ratchet metrics (`scripts/ui-lint-metrics.sh`)

`scripts/ui-lint-metrics.sh` counts eight high-drift template metrics with zero npm dependencies (`bash` + `perl`), designed either to plug straight into an app's `scripts/ci/ui-lint.sh` (`--count <metric>`) or to run standalone against a baseline file (`--baseline scripts/ci/ui-lint-baseline.txt [--update-baseline]`). Counts are **ratchets only**: existing non-zero debt passes CI (`current <= baseline`), and CI fails only when a metric rises (`current > baseline`).

| Metric | Rule | What it counts | Opt-out / exemptions |
|---|---|---|---|
| `filter_button` | `UI-FLT-04` (#191) | `<button>Filter</button>` or `<input type="submit" value="Filter">`, plus any submit button outside `<noscript>` inside a GET filter `<form>` | `<noscript>` Apply/Search (`oconeco/filters`, `oconeco/table-search`), `type="button\|reset"`, POST/PUT/PATCH/DELETE forms, `data-not-filter-form` |
| `title_attr` | `UI-GEN-06` (#180, #213) | `title=` or `th:title=` on any element except `<title>` and `<abbr>` (quote-aware) | `<title>` and `<abbr>` only (use `oconeco/hover-card`) |
| `gold_text` | `UI-COL-07`, `UI-COL-01` | Gold/amber/`text-accent` text on a light surface, parameterized per app palette via `--app` (table below) | `<input type="checkbox\|radio">` check fill, dark chrome fills (`bg-sidebar*`, `bg-header*`, `bg-ink*`), `text-accent-ink`, `data-allow-gold-text` |
| `hand_filter_form` | `UI-FLT-01`, `UI-FLT-06` (#191, #192) | Explicit GET `<form>` (`method="get"` / `hx-get`) holding `<select>` or filter `<input>` controls outside `oconeco/filters` and `oconeco/table-search` (missing `data-filters-form`) | `data-filters-form`, `oconeco/mini-table.html` (`UI-TBL-51`), `<textarea>`/file/password forms, `th:replace` stubs, `data-not-filter-form="<reason>"` |
| `page_size_select` | `UI-PGR-05` (#193) | Hand-written `<select name="size">` or prefixed `<select name="*_size">` | `oconeco/table`'s `<select data-pager-size>`, `data-not-page-size` |
| `long_ago_date` | `UI-TBL-09`, `UI-TBL-17` (#176, #179) | Template lines formatting relative `"… ago"` dates (`3 hours ago`, `5m ago`, `${x} ago`, `+ ' ago'`, `</span> ago`) instead of `Cell.agoCompact` / `dateCompact` / `dateStacked` | `data-allow-long-ago` or `<!-- ui-lint:allow-long-ago -->` |
| `muted_td` | `P3` (#242, #498) | A `<td>` tag carrying `text-ink-muted` (tag-aware: multi-line tags and `th:classappend` values count) | `data-allow-muted-td="<reason>"` on a cell that really is secondary metadata (date, id, hint) |
| `small_title` | `P3` (#242, #498) | An `<h2>` or `<h3>` tag carrying `text-sm font-semibold` (panel titles are `text-base font-bold`) | `data-allow-small-title="<reason>"` |

**`gold_text` pattern per app palette (`--app <palette>`):**

| `--app` value | Light-theme `--accent` | Exact `gold_text` pattern |
|---|---|---|
| `shared-themes` (default; apps on `oconeco-ui-lib/themes.css`) | Dark >=4.5:1 ink on every light theme (`charcoal` `#0D5AA4`, `ledger-green` `#2E6912`, `public-record-blue` `#0057A3`, `federal-teal` `#196667`, `slate-indigo` `#4338CA`, `high-contrast` `#0033CC`, `honey-gold` `#0C2340`, `paper` `#2A2A26`); gold `#F2B33D` only on dark `night` | Literal Tailwind `([a-z0-9-]+:)*text-(amber\|yellow)-[0-9]{2,3}(/[0-9]+)?` + inline `style` `color: #f59e0b\|#fbbf24\|#eab308\|#d97706\|#ca8a04\|#fcb806\|#feb603\|#f7a21b\|#e9a21f\|#e8961a\|#f2a51f\|#f2b33d\|#ffd500` or `var(--brand-gold)` |
| `corpusminder` (legacy `tailwind-input.css` until oconeco-ui#7 completes) | Gold `#E9A21F` / `#F59E0B` / `#E8961A` (~2.2:1 on `#FFFFFF`) in `cm-navy-amber` (default), `light`, `navy-gold`, `logo-split`, `cm-antique-gold`, `cm-sand` | `shared-themes` pattern **plus** `([a-z0-9-]+:)*text-accent(/[0-9]+)?` (not `text-accent-ink`) in app templates outside `oconeco-ui-lib/` |
| `fand-app` (`ledger-green`, daisyUI -> `themes.css`) | Dark green `#2E6912` (never gold) | `shared-themes` pattern **plus** daisyUI `([a-z0-9-]+:)*text-warning` |
| `SAMlytics`, `civicstrata`, `spring-search-tempo` (Bootstrap 5 -> Tailwind 4 + `themes.css`) | Teal `#196667`, blue `#0057A3`, indigo `#4338CA` (never gold) | `shared-themes` pattern **plus** Bootstrap `([a-z0-9-]+:)*text-warning(-emphasis)?` |

- **Adopting in an app's `scripts/ci/ui-lint.sh`:**
  - Per-metric call: `"$REPO_ROOT/oconeco-ui/scripts/ui-lint-metrics.sh" --app corpusminder --count "$metric" "${TEMPLATES_DIRS[@]}"`
  - Standalone ratchet: `"$REPO_ROOT/oconeco-ui/scripts/ui-lint-metrics.sh" --app corpusminder --baseline "$BASELINE_FILE" "${TEMPLATES_DIRS[@]}"` (add `--update-baseline` to refresh/merge the eight keys).
  - Inspect offending lines: `"$REPO_ROOT/oconeco-ui/scripts/ui-lint-metrics.sh" --app corpusminder --list <metric> "${TEMPLATES_DIRS[@]}"`
- **Self-tests** (CI job `templates`): `cd tests/templates && npm test` runs `ui-lint-metrics.test.mjs` and `template-edit-reminder.test.mjs` alongside `selftest.test.mjs`.

## Filters panel (oconeco-ui#191, UI policy §5 "Filters")

`oconeco/filters :: panel(id, action, table, activeCount, fields)` is the one filter panel: filters apply on change, no "Filter" button. It is `oconeco/panel :: panelopen` (collapsed unless `activeCount > 0`, then open; a saved open/closed state still wins) around a GET form that htmx sends to `action` and swaps into `table.swapTarget` (`outerHTML`, `hx-push-url`, `hx-indicator` = `table.loadingSelector`, `hx-sync="this:replace"`).

- **Use it:** the table must be `TableModelBuilder.inPlace()` and the controller must answer an htmx request with `oconeco/table :: table` (`TableFragmentRequest.wantsFragment`). Copy the markup from the comment at the top of `templates/oconeco/filters.html`; load `oconeco/js/filters.js` after `keymap.js` and `panel.js`. `fields` is a fragment expression holding the controls, each with a `name`; a `th:fragment` written in the page also renders where it sits (a second, dead copy outside the form), so wrap it in `<th:block th:if="false">` or keep it in its own fragments file; use `type="text"`, not `type="search"` (Chrome clears a search field on Esc, and Esc must not clear a filter).
- **When it applies:** `change` on any control (a text field only if its value changed since the last apply, so blur after the debounce sends nothing); `input` on a text-like control after 300 ms of quiet; Enter at once. No keydown listener, no `localStorage`.
- **What it sends:** the form's fields, `page` dropped (page 1), and `sort`, `cols`, `size` copied from the **current URL** (change the list with `data-filters-keep="a,b"` on the form). The issue asked for `hx-include`; the DOM goes stale after an in-place sort click (the sort links change the URL, not the form), so the URL is the source. Empty fields are sent as `name=`, as a plain GET form always did: a controller that treats absent and empty differently sees what it saw before.
- **Count and Clear:** the band title ("Filters (n)") and the Clear button follow the controls on every change. "Off" is `""` (a checkbox: unchecked); a control whose off value differs says `data-filter-off="0"`. A server that wants its own count to win adds `<th:block th:replace="~{oconeco/filters :: count('desk-filters', ${activeCount})}"/>` to the table response (an htmx out-of-band swap into the band title); it needs the response to render two fragments (Spring's `FragmentsRendering`). The first load always uses the server's `activeCount`.
- **History:** Back/Forward restores the controls from the URL (`htmx:historyRestore`).
- **Keyboard:** `f` (keymap id `filters.toggle`, scope `table`) folds or unfolds the first visible filters panel and focuses its first field. Apps with a server-side action catalogue (corpusminder's `KeymapActionCatalog`) add the id by hand.
- **No script:** the form is a plain GET and a `<noscript>` Apply button submits it.
- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Filters" section with a small in-place table and an `oconeco/filters :: panel` over it (a Stage select and a text box). `tests/js/specs/filters.spec.js` is the working demo: it serves exactly that page from a fake server and drives it.
- **Test:** `FilterFragmentTest` pins the template's markup; `tests/js/specs/filters.spec.js` runs against the three htmx builds (select change re-renders the table, count updates, Clear resets, typing debounce, Enter, Esc, sort kept, page dropped, Back, `f`, no-script).

## Table search: the smart search box (oconeco-ui#192, UI policy §5 "Table search")

`oconeco/table-search` is the table's own search box: search as you type over title and description. Typing filters the table in place and also drops up to 8 suggestions under the box. Fragments (all in `templates/oconeco/table-search.html`, usage and the endpoint contract in its top comment): `box(id, action, table, value, suggestUrl, placeholder)` is the box on its own (a GET form wired exactly like the filters form); `field(id, name, value, suggestUrl, placeholder)` is just the input and its list, for use as one of the fields of an `oconeco/filters :: panel`; `suggestions(items)` renders the endpoint's answer from `TableSearchSuggestion(href, title, snippet)` objects (a Map with those keys works too).

- **Use it:** the table must be `TableModelBuilder.inPlace()` and answer an htmx request with `oconeco/table :: table`. Load `oconeco/js/filters.js` and `oconeco/js/table-search.js` after `keymap.js`. The in-place filtering is filters.js's (300 ms, page 1, sort/cols/size kept from the URL, push-url); table-search.js only drives the suggestions and the keys.
- **The suggest endpoint (the app writes it, the lib does not care how it matches):** `GET <suggestUrl>?q=<text>` returns an HTML fragment, no layout. Each suggestion is one element with `role="option"` and `data-href` (a path or URL on this site; anything else is ignored), holding `[data-suggest-title]` and optionally `[data-suggest-snippet]` as plain text. The lib wraps each typed word in `<mark>` (DOM text nodes, no `innerHTML` from user text); the server does not highlight. The first 8 options are used; an empty answer closes the list. Stale answers (a newer keystroke, Esc, blur) are dropped.
- **Keys (through `keymap.js`; no keydown listener):** `table-search.focus` Ctrl+/ focuses the first visible box; `table-search.move` ↓/↑ (↓ on a closed list with text reopens it, ↑ from the first suggestion returns to the typed text); `table-search.open` Enter opens the selected suggestion, with none selected it does nothing here and the form applies the search; Esc closes the list through `keymap.pushLayer`, and `table-search.leave` turns the next Esc (nothing left to close) into leaving the box. Single letters never fire inside the box (keymap's own typing guard). Apps with a server-side action catalogue add the four ids by hand.
- **Accessibility:** `role="combobox"` with `aria-autocomplete="list"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`; `role="listbox"` and `role="option"` with `aria-selected`; a polite `role="status"` line says "8 suggestions". The input is `type="text"` (Chrome clears `type="search"` on Esc).
- **Not copied from corpusminder's `sayt-combobox.js`:** its global key grabs (the cause of the keyboard-collision bug in the policy's survey). Here the arrows and Enter act only while focus is in the box.
- **No script:** the form is a plain GET and a `<noscript>` Search button submits it; no suggestions.
- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Table search" section with a small in-place table, `oconeco/table-search :: box(...)` over it, and a stub suggest endpoint (a controller returning `oconeco/table-search :: suggestions` over an in-memory list). `tests/js/specs/table-search.spec.js` is the working demo: it serves exactly that page from a fake server and drives it.
- **Test:** `TableSearchFragmentTest` pins the template's markup and the suggestions fragment; `tests/js/specs/table-search.spec.js` runs against the three htmx builds (typing filters and suggests with the match highlighted, the 8 cap, debounce, ↓ + Enter navigates, ↑ returns to the typed text, Enter with none selected applies only, Esc then Esc, Ctrl+/, no shortcut fires on letters typed in the box, click and off-site href, stale answers).

## Attached items, add one, run status: the admin-page pattern (oconeco-ui#230, UI policy §5 "Attached-items admin pages")

First user: corpusminder's per-corpus lens page (`/admin/corpus-lenses/{corpusId}`, corpusminder-spring#4196). The same shape fits any "things switched on for this owner" page: forum lenses, corpus sources, API-client scopes, saved searches per workspace. **No new fragment or JS ships with this section**: it names the existing pieces to use, the classes, and two gaps (below). Rules and ids: policy §5; `UI-TBL-57`..`UI-TBL-60`, `UI-JOB-11`, `UI-JOB-12` in `docs/rules-index.md`.

Page order (narrow screens, below `xl` 80rem): **(1) attached-items table** in a panel · **(2) "Add a …" picker** in the panel directly under it · **(3) "Runs" status panel**, one column. One `<h1>` (the breadcrumb), one `oconeco/panel` per region, nothing else. From `xl` up the page is two columns, see "Wide-screen layout" below. Added 2026-12-10, oconeco-ui#238: at 1920px the one-column order left a one-row table stretched across the page above a 450px picker, about 60% of the screen blank.

### 0. Wide-screen layout (`lg` and up, with `oconeco/split`)

Table on the left (default ~67%), "Add a …" picker and Runs stacked on the right (remaining width), separated by `oconeco/split :: handle` (required on all right-rail supporting-cards pages across all apps, oconeco-ui#272; saved in `PanelState.widthPct`); below `lg` the three panels stack in DOM order (table, picker, runs, so no `order-*` classes).

```html
<div data-oc-split="lenses-cols" data-oc-split-default="67"
     th:with="splitPs=${panelStates != null ? panelStates.get('lenses-cols') : null}"
     th:style="|--oc-split-start: ${splitPs != null and splitPs.widthPct != null ? splitPs.widthPct : 67}%|"
     class="flex flex-wrap lg:flex-nowrap gap-2 items-start">
  <div data-oc-split-start class="min-w-0 w-full lg:w-auto lg:flex-[0_0_var(--oc-split-start)]">
    <th:block th:replace="~{oconeco/panel :: panelx('lenses-panel', 'Lenses switched on', null, ~{:: lenses-count}, null, ~{:: lenses-table})}" />
  </div>
  <th:block th:replace="~{oconeco/split :: handle('lenses-cols', 67)}" />
  <div class="min-w-0 w-full lg:w-auto lg:flex-1 flex flex-col gap-4">
    <th:block th:replace="~{oconeco/panel :: panel('lenses-add', 'Add a lens', null, null, ~{:: lenses-add-body})}" />
    <th:block th:replace="~{oconeco/panel :: panel('lenses-runs', 'Runs', null, null, ~{:: lenses-runs-body})}" />
  </div>
</div>

<!-- Fragment definitions: panels first, then ONE th:if="false" block (never rendered in place). -->
<th:block th:if="${false}">
  <span th:fragment="lenses-count" class="text-xs text-ink-muted tabular-nums" th:text="${lenses.size()}">1</span>
  <div th:fragment="lenses-table"><th:block th:replace="~{oconeco/table :: table(${lensTable})}" /></div>
  <div th:fragment="lenses-add-body" class="px-3 py-2">
    <th:block th:replace="~{oconeco/table-search :: field('add-lens', 'q', null, '/admin/corpus-lenses/42/candidates', 'Search hierarchies to switch on')}" />
  </div>
  <div th:fragment="lenses-runs-body" class="px-3 py-2">
    <th:block th:replace="~{oconeco/job-progress :: jobProgress('run-7', ${runningJob})}" />
  </div>
</th:block>
```

- **Define the fragments inside one `<th:block th:if="${false}">`, after the panels.** Thymeleaf renders a `th:fragment` in place as well as where it is inserted, so a fragment declared as a live sibling of its panel puts every panel's content on the page twice, with duplicate ids. The `th:if="${false}"` block is never rendered, but its fragments are still selectable by `~{:: name}` (corpusminder-spring `templates/fragments/attachments.html` does the same).
- `items-start` is what keeps a short table from being stretched: without it each grid cell stretches to the tallest column and the table panel grows empty space below its one row. Both columns carry `min-w-0` so a long name truncates inside its cell (the table is `table-layout: fixed`) instead of widening the grid.
- Names in the example are the page's own (`lensTable`, `lenses`, `runningJob`, the ids); the classes and fragments (`oconeco/panel :: panel`/`panelx`, `oconeco/table :: table`, `oconeco/table-search :: field`, `oconeco/job-progress :: jobProgress`) are the lib's. The Runs "Recent" mini-table and the Run button's `hx-target="#lenses-runs"` go inside the Runs body as in section 3.
- **A short table does not stretch one row across the screen.** The table fills its column (about 1100px at 1920px, never `max-w-*`, UI-GEN-02) but its columns are fixed: every non-primary column has a `widthRem` and the actions column `actionsColumnWidth`, so the slack goes to the name column only (section 1 table). Status, Last run, Hits and the buttons stay together at their normal width at the right edge of a 2/3-wide column instead of drifting apart. The blank below a one-row table is fine and expected (the panel is `items-start`); do not pad rows, add `min-h-*` or move the picker under it to fill it. Not stretching also means no `w-full` cards in the right column: the picker and Runs panels take the column's width and their natural height.
- **Never repeat a solid `btn-primary` per row.** Rows carry `btn-secondary text-xs` (Run) and at most one `btn-quiet`. A solid `btn-primary` is the page's one main action, and this page has none in the table; on a wide screen the repeated solid buttons are what make a short table look louder than the page around it.

### 1. Attached-items table

`oconeco/table` (not a hand-written `<table>`, not `mini-table`: it has no action buttons) built with `TableModelBuilder("lenses", "/admin/corpus-lenses/42").inPlace()`, inside `oconeco/panel :: panelx(...)` whose band title is the plain noun ("Lenses switched on") and whose `headerRight` is the count.

| Column | Builder | Markup/class |
|---|---|---|
| Name (primary, links to the item's detail page) | `.primaryColumn("Hierarchy")` | default label link; item type glyph via `.entityIcon("hierarchy")` |
| Status | `.column("status", "Status", sortable = true, widthRem = 7)` | state pill (skill "State pill"): `<button class="badge badge-ok badge-toggle" aria-pressed="true" aria-label="Status" hx-post=".../toggle" hx-target="this" hx-swap="outerHTML">On</button>`; off = neutral pill, never `badge-bad` |
| Last run | `.column("lastRun", "Last run", sortable = true, widthRem = 6)` | `Cell.agoCompact(instant)`; hover card has the full date |
| Hits (any count) | `.column("hits", "Hits", sortable = true, align = ColumnAlign.RIGHT, widthRem = 5)` | `Cell.number(hits)`; right-aligned, `tabular-nums` comes from the table |
| Actions (last, before the pop-out cell) | `.actionsColumnWidth(12)` | from the app's `actionsFragment`, below |

Actions cell (`text-right whitespace-nowrap`): **one** primary action as `<button type="button" class="btn-secondary text-xs" hx-post=".../run" hx-target="#lenses-runs" hx-swap="outerHTML">Run</button>`, then at most one quiet one `<button type="button" class="btn-quiet text-xs" hx-post=".../off" ...>Switch off</button>`. A row with two modes (Full / Update only) gets a `btn-secondary` plus a small menu, never two same-weight buttons. Reversible actions run at once with the Undo toast (P6); only a destructive one opens the shared `<dialog>` confirm. Keys: the table's own (`j`/`k`, Enter, `o`, `e`); the Run button needs no key of its own unless the page already has one.

Contrast, the part the lens page got wrong ("horribly washed out"): the item's name and its **state/outcome cells (Status, Hits, Last run)** are full-ink. The primary link already is; `oconeco/table` and `oconeco/mini-table` render every cell `text-sm text-ink` (since #242; before that non-primary cells were `text-ink-muted`, so those columns had to return `Cell.html("<span class=\"text-ink font-medium\">412</span>")`, which is now only needed for weight). The status pill is already a badge. Headers are `text-label` on the `bg-surface-2` band (the table does this), the panel border is the `--line` region border (>= 3:1 since #207), rows are divided by `divide-hairline`, hover `bg-row-hover`, cursor row `bg-row-selected` plus the 3px accent bar. **Never** dim a row with `opacity-*`, a literal grey or `text-ink-muted` on its primary value to say "off": an off item shows the neutral pill and sorts **after** the on ones (default sort: on first, then name), at the same ink. `text-ink-muted` is for secondary facts only (created date, ids, a zero count).

Empty: `oconeco/empty :: empty('No lenses switched on for this corpus yet.', null, null, null, null, null)`; the picker right below it is the call to action.

### 2. Add one from a long list: the SAYT picker

Replaces a column of per-row "Activate" buttons. One search box in its own panel under the table ("Add a lens"):

- **Look and behaviour:** the combobox of `oconeco/table-search :: field('add-lens', 'q', null, '/admin/corpus-lenses/42/candidates', 'Search hierarchies to switch on')` (same ARIA, keys and 300 ms debounce as the table search; the page's `Ctrl+/` focuses it only if it is the page's only search box, otherwise leave the table without a search box: an attached list is short).
- **Candidates endpoint:** `GET .../candidates?q=` returns only items **not yet attached** and **visible to the caller** (a hidden item is never offered, not greyed out). Empty `q` returns the first 8 by name, so the list is browsable before typing. Up to 8 shown, "n more, keep typing" as a last non-option line when truncated.
- **Picking is an action, not navigation:** each candidate is a row that POSTs to the add endpoint. Until the lib has a pick mode (gap A below), render each candidate exactly like `mini-table.html`'s search-as-add row: `<form hx-post=".../add" hx-target="#lenses-panel" hx-swap="outerHTML"><input type="hidden" name="hierarchyId" value="7"><button type="submit" class="text-xs text-accent hover:underline">+ Add lens 'Skills taxonomy'</button></form>`, in a list under the box that the search endpoint refreshes (`hx-get` on the box, `hx-trigger="input changed delay:300ms"`, `hx-target` = the list). Never a GET that changes state, never `data-href` to an "add" URL.
- **After picking:** the response swaps the attached-items panel (new row present, row focused, `aria-live` status "Added Skills taxonomy") and the box clears and keeps focus.
- **No candidates left:** the box is replaced by one muted line, "All 14 hierarchies are already on."

### 3. Runs status panel

`oconeco/panel` titled "Runs" (`id="lenses-runs"`), two parts, running first:

- **Running now:** one `oconeco/job-progress :: jobProgress('run-<jobId>', ${job})` per running run, stacked, each built from a `com.oconeco.ui.job.JobProgress` (stage = the hierarchy and mode, e.g. "Skills taxonomy, Full"; `done`/`total` = items; `startedAt`, `lastProgressAt`). Each block polls its own single-run endpoint (every 5 s) and stops itself at its terminal state: that is the lib's stop rule, nothing to hand-write. Nothing running: one muted line "Nothing running."
- **Recent:** a small table of the last 5 finished runs (`oconeco/mini-table`, columns When · Hierarchy · Took · Hits written · Status; Status is a plain `badge-ok` / `badge-bad` word, not a pill). It re-fetches when a run ends: the terminal response of a run's poll endpoint sends `HX-Trigger: lens-run-finished`, and the recent table carries `hx-get=".../recent" hx-trigger="lens-run-finished from:body" hx-swap="outerHTML"`.
- **Polling only while something runs** falls out of the above: no running run, no `hx-trigger` anywhere in the panel. A run **started from this page** appears at once because the Run button's `hx-post` returns the "Running now" part (target `#lenses-runs-running`). A run started by someone else shows after a reload; the panel says so in its hover-card help, it does not poll for strangers.
- Do not use `oconeco/working` here (that is for one in-flight browser-side call).

### Gaps (not built; each is a follow-up, see the PR)

- **A. Pick mode for `table-search`.** A candidate that POSTs (`data-post` + `data-pick-target`, Enter and click both pick, box clears) so the picker is one fragment (`oconeco/add-picker :: picker(...)`) instead of the interim list above.
- **B. Compact job row.** Built: `jobProgressCompact` (oconeco-ui#483), see "Compact job progress" above.

- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add an "Attached items" section there: the table panel with one on row, one off row and one stalled-run row, the picker with three candidates, the Runs panel with one running and two finished runs. Corpusminder's `/admin/corpus-lenses/{corpusId}` is the first live copy.

## Operator settings (`oconeco/settings`, UI-FRS-16)

Shared operator-settings page and row fragments for every Spring Boot app (`templates/oconeco/settings.html`, `static/oconeco/css/settings.css`, `static/oconeco/js/settings.js`, Kotlin models in `com.oconeco.ui.settings`).

```html
<th:block th:replace="~{oconeco/settings :: page(${settings})}"></th:block>
```

- **Models:** `SettingsPageModel(groups)` → `SettingGroupModel(name, rows, id, help)` → `SettingRowModel(key, label, description, kind, value, ...)` where `kind` is `SettingKind.BOOLEAN`, `NUMBER`, `SELECT`, or `TEXT`. Read-only env/yml pins set `readOnly = true` and `readOnlyReason`.
- **Layout:** quick filter (`type="text"`, never `type="search"`), live override counter, group jump links, and a responsive 2-column grid (`xl`+) of collapsible `oconeco/panel` cards (`resize-none`, `fit=false`).
- **Controls:** booleans render as a single clickable state pill (`ui-badge-ok` / `ui-badge-neutral`, `aria-pressed`, hover card popover — never a `<select>` + Save); numbers, selects, and text autosave via HTMX and swap `closest [data-setting-key]` (`oconeco/settings :: row(${row})`).
- **Undo toast:** controllers emit `SettingUndoTrigger.build(key, message, undoUrl, undoValue)` in `HX-Trigger`, handled automatically by `oconeco/js/toast.js` + `oconeco/js/undo-toast.js` (no `hx-confirm`).
- **Tests:** `SettingsFragmentTest` and `tests/js/specs/settings.spec.js`.

## Tabs and segmented controls (`oconeco/tabs`, UI-GEN-13, issue #314)

Shared tab strip and segmented-tab component (`templates/oconeco/tabs.html`, `static/oconeco/js/tabs.js`, Kotlin models in `com.oconeco.ui.tabs`), eliminating per-app `bg-surface` vs `bg-surface-2` hairline tab drift and `text-ink-muted` clickable tab labels.

```kotlin
val forumTabs = TabStripModel(
    id = "forum-main-tabs",
    ariaLabel = "Forum content",
    // null in "Show both" stacked mode leaves visible tab-only buttons unselected until clicked;
    // otherwise resolveActive enforces P7 (?tab= wins over savedTab, skipping hidden/disabled items).
    activeKey = if (isBoth) null else TabStripModel.resolveActive(
        items = items,
        urlTab = request.getParameter("tab"),
        savedTab = savedTabKey,
        defaultKey = if (showWorkTab) "work" else "content",
    ),
    saveUrl = if (canSave) "/forums/${forum.id}/layout" else null,
    attached = true,                            // rounded-t-md border-b-0 above #forum-main-widget
    items = items,                              // TabItem("work", "Work", badge = "$workOpenCount open", ...), etc.
)
```

```html
<!-- Load once in the layout (with hover-card.js when tabs carry helpText/helpHtml): -->
<script src="/oconeco/js/hover-card.js" defer></script>
<script src="/oconeco/js/tabs.js" defer></script>

<!-- Plain strip, or stripAside when a trailing control (e.g. "Stack Content + Discussion") sits inside the bar: -->
<th:block th:replace="~{oconeco/tabs :: strip(${forumTabs})}"></th:block>
<th:block th:replace="~{oconeco/tabs :: stripAside(${forumTabs}, ~{:: layoutToggle})}"></th:block>
```

- **Contrast (`UI-GEN-13`):** active tab renders `bg-accent text-accent-ink font-semibold` (checked at >= 3:1 fill contrast against `--band` / `--surface-2` / `--surface` and >= 4.5:1 text contrast on `--accent` across all 9 themes by `ThemesCssContrastTest`, `tests/colour/active-tab-contrast.test.mjs`, and `tests/js/specs/tabs.spec.js`). Clickable inactive tabs render full `text-ink` (>= 7:1); secondary badges (`TabItem.badge`) switch automatically between `text-accent-ink` on the active tab and `text-ink-muted` on inactive tabs; disabled tabs (`disabled = true`) render `text-ink-muted cursor-not-allowed`.
- **Two container variants (`TabStripVariant`):** `BAR` (default, `bg-band border-line-strong`; pass `attached = true` when flush on top of a panel/widget) and `SEGMENTED` (compact inline `bg-surface-2 border-line-strong`, e.g. inside an `oconeco/panel :: panelx` `titleAside`; `data-no-fold` is built in so clicking a tab never folds the panel).
- **Three switching modes (`TabItem`):**
  - **Client-switched** (`panelId` set, `href` and `hxGet` null): `<button type="button" role="tab" aria-controls="...">` toggles `[role="tabpanel"]` elements in place and fires a bubbling `oconeco:tab-show` event on a newly revealed panel (for `hx-trigger="oconeco:tab-show once"` lazy loads).
  - **HTMX-switched** (`hxGet` set, with strip or per-item `hxTarget` / `hxSwap`): `<button type="button" role="tab" hx-get="...">` swaps the target container while `tabs.js` updates active state, URL query parameter, and saved prefs.
  - **Link-based** (`href` set, `hxGet` null): plain `<a href="...">` navigation links (no `role="tab"`, `aria-selected`, or roving `tabindex`) with `aria-current="page"` on the active link for full-page routes (Ctrl/Cmd/middle-click opens a new tab untouched). A link-only strip renders `<nav id="${tabs.id}" data-oconeco-tabs>` (wrapped in `<div id="${tabs.id}-bar">` when `stripAside` provides an aside slot). A mixed strip combining button tabs and links renders an outer visual wrapper `<div id="${tabs.id}-bar">` containing `<div id="${tabs.id}" role="tablist" data-oconeco-tabs>` for the button tabs and a sibling `<nav id="${tabs.id}-nav" data-oconeco-tabs>` for the links, keeping links and trailing aside controls outside `role="tablist"`. Buttons always render before links on screen, whatever order the `TabItem`s were declared in (a strip declared interleaved is reordered). When a link becomes current (URL `?tab=`, Back/Forward or `OconecoTabs.activate()`), `tabs.js` hides every button tab's panel; returning to a button tab shows its panel again (issue #369).
- **Hover-card help (`TabItem.helpText` / `TabItem.helpHtml`):** renders a native `popover="auto"` tooltip wired by `hover-card.js` (~400ms hover or focus + `i`, Esc closes; supports structured HTML from `HoverCardHtml.of(...)`), never `title=`.
- **Keyboard & URL state (`tabs.js`):** widget-scoped `←`/`→` (wrapping) and `Home`/`End` roving-tabindex navigation on `[role="tablist"][data-oconeco-tabs]` button strips (`tabindex="0"` on one tab, `"-1"` on siblings, skipping `hidden` and `disabled` tabs; marked `// keymap-exempt` per `UI-KEY-02`). Client-switched tabs activate immediately on arrow keys; HTMX tabs move roving focus on arrow keys and activate on `Enter`/`Space`; link strips (`<nav data-oconeco-tabs>`) keep native `Tab` focus order and `Enter` link navigation. On load (and `popstate` / `htmx:historyRestore`), `?tab=<key>` (or a prefixed `paramName = "cloud_tab"`, or `paramName = null` to opt out) always wins over the saved preference without overwriting the server setting (P7) — activating the matching button tab or moving `aria-current="page"` and active fill/badge classes onto the matching nav link (leaving the nav strip alone when the URL has no matching key). Clicking a button tab updates the URL via `history.replaceState` and persists via `saveUrl` (`POST`, `application/x-www-form-urlencoded` + CSRF) or `savePanelId` (`PUT` JSON `{panelId, tab}` to `<meta name="oconeco-panel-prefs-url">`); clicking a nav link persists and navigates natively. Dispatches `oconeco:tab-change` (`{stripId, tab, previousTab, source}`) and exposes `OconecoTabs.activate(stripOrId, key)` (activating a button tab or moving the nav-strip highlight without navigating) / `OconecoTabs.sync(root)`.
- **ui-kit:** the lib has no ui-kit page (each app hosts `/admin/ui-kit`). Add a "Tabs & segmented controls" section there rendering one `TabStripVariant.BAR` strip (4 tabs: active with badge, clickable inactive with badge and `HoverCardHtml.of(...)` help, plain clickable inactive, and `disabled = true`) over matching `role="tabpanel"` panes, plus one `TabStripVariant.SEGMENTED` strip (`paramName = "seg_tab"`) inside an `oconeco/panel :: panelx` `titleAside`, so active fill contrast, `?tab=` deep-linking, `←`/`→`/`Home`/`End` roving focus, and `i` hover cards can be checked in every theme. `TabsFragmentTest`, `test/tabs-callers.html`, and `tests/js/fixtures/tabs.html` show the exact calls and markup.
- **Tests:** `TabsFragmentTest`, `ThemesCssContrastTest`, `tests/colour/active-tab-contrast.test.mjs`, `tests/colour/template-text-guard.test.mjs`, and `tests/js/specs/tabs.spec.js`.

## Confirm dialog (`oconeco/confirm-dialog`, UI-FRS-03, issue #263)

Shared, keyboard-accessible native `<dialog>` confirmation modal for irreversible or outward-facing actions (`templates/oconeco/confirm-dialog.html`, `static/oconeco/css/confirm-dialog.css`, `static/oconeco/js/confirm-dialog.js`), closing Gap G4 so apps never use `window.confirm()`, `window.alert()`, or `hx-confirm`. Reversible actions must still run immediately with an Undo toast (P6).

```html
<!-- Load once in the layout: -->
<link rel="stylesheet" href="/oconeco/css/confirm-dialog.css">
<script src="/oconeco/js/confirm-dialog.js" defer></script>
<th:block th:replace="~{oconeco/confirm-dialog :: dialog}"></th:block>

<!-- Declarative HTMX, form, or link trigger (name the exact object and consequence): -->
<button type="button" class="btn-danger"
        hx-delete="/corpora/42" hx-target="#corpus-list"
        data-oconeco-confirm="Permanently delete corpus 'Elections 2024'? This cannot be undone."
        data-oconeco-confirm-title="Delete corpus"
        data-oconeco-confirm-ok="Delete corpus">Delete corpus</button>
```

- **Declarative attributes:** `data-oconeco-confirm` (required plain-English object + consequence, never generic `"Are you sure?"`), plus optional `data-oconeco-confirm-title`, `data-oconeco-confirm-detail` (muted note), `data-oconeco-confirm-ok`, `data-oconeco-confirm-cancel`, and `data-oconeco-confirm-kind` (`danger` default, or `primary` for non-destructive outward-facing actions such as sending email or publishing). Works on `hx-*` elements (intercepts `htmx:confirm` cleanly and resumes via `issueRequest(true)` with zero `window.confirm` calls), standard `<form>` / submit buttons (preserves submitter name/value and runs before `busy-dialog.js`), `<a href>` links, and standalone `<button type="button">` elements. Modifier clicks (Ctrl/Cmd/Shift/Alt) on confirm buttons/links and middle-clicks on confirm links still ask first and run the confirmed action in the current page, and native listeners only defer to `htmx:confirm` when htmx has an active listener for that event on the element.
- **Submit buttons and extra click handlers (#371):** a form submit button (including a `<button>` with no `type`) that carries `data-oconeco-confirm` itself is asked on click, before any other click listener on it runs, so a handler that calls `preventDefault()` and `fetch(...)` no longer acts unconfirmed. It still prompts once: confirming re-clicks the button, so the submitter name/value and the `submit` event are kept, and an invalid form shows its validation message instead of asking. A confirm attribute on the `<form>` is still asked at submit time. **Buttons in an htmx form:** when htmx handles the form's `submit` (`hx-post` etc. on the `<form>`, including `hx-trigger="submit delay:..."` or `throttle`), the button is not asked on click; the question comes from `htmx:confirm` (once, after any delay, with the button's own message). A button in such a form that has its own click handler doing the work (`preventDefault()` plus `fetch(...)`) is therefore not covered and must call `await OconecoConfirmDialog.confirm(...)` itself. **Not covered:** a button that htmx itself handles (`hx-post` etc. on the button) asks in `htmx:confirm`, which fires after the button's other click listeners have run; such a listener must not perform the action, or must call `await OconecoConfirmDialog.confirm(...)` first. Never pair `data-oconeco-confirm` on a form with a button handler that calls `preventDefault()` and does its own request: put the attribute on the button, or confirm in the handler.
- **Programmatic API:** `await OconecoConfirmDialog.confirm({ title, message, detail, confirmLabel, cancelLabel, kind, triggerEl })` (or shorthand `OconecoConfirmDialog.confirm(message)`) returns `Promise<boolean>`. `OconecoConfirmDialog.close()` and `OconecoConfirmDialog.isOpen()` are also exposed. If the layout omits `oconeco/confirm-dialog :: dialog`, the script creates an identical fallback `<dialog>` lazily.
- **Safety, keyboard & themes:** Cancel sits on the left (`btn-secondary`) and receives default focus so accidental Enter never destroys data; the destructive action sits on the right (`btn-danger` via `oconeco/button`). `Tab` / `Shift+Tab` stays trapped inside the dialog; `Esc` closes only the confirm dialog (never pops an underlying `keymap.js` layer) and restores focus to the trigger. Styled with theme tokens (`--surface`, `--line`, `--ink`, `--bad`, ≥ 3:1 borders, ≥ 7:1 text, `100dvh` internal scroll, 44 px coarse touch targets). Guarded against double-loading and cleans up listeners on `htmx:beforeCleanupElement`.
- **Tests:** `ConfirmDialogFragmentTest`, `NoLiteralPaletteClassesTest`, and `tests/js/specs/confirm-dialog.spec.js`.
