# Per-layer tools menu — grouped by kind, inherited state, "applies at" hints — 2026-12-02

**Status: proposal for Sean's review (oconeco-ui#128, screen 4 of the workspace UI brief, parent #33).**
Nothing here is built. No policy text changes until Sean answers §10.

Builds on: corpusminder `docs/design/workspaces-and-tools.md`
(https://github.com/seanoc5/corpusminder-spring/blob/master/docs/design/workspaces-and-tools.md; defaults approved
2026-11-08), Q6 (tools: the three kinds, the inventory, the proposed tools), Q3 (inheritance), Q7 (when the layering
is hidden); the merged read-only API `GET /api/forums/{id}/tools[?topicId=]` (corpusminder#2009, PR #2015, doc
`docs/api/forum-tools.md`); policy §3 (state pill), §4 (keyboard), §5 (one-line rows), §8 rule 6 (page actions).
Sibling proposals, open at the time of writing and **not merged**: settings page + source label (PR #132, #127),
workspace home (PR #131, #126), (re)analyze menu + cost chip (PR #133, #129). Where this file leans on one of them it
says so; if one changes, §9 lists what moves.

**Baseline not captured.** `tests/screens/ux-shots.js` needs the `ux-bot` credentials file and `npm ci`; this
worker's sandbox has neither (live app answers on :8085 with a login redirect). "Today" below is taken from the
design doc's account of the code, not from a screenshot. Confirm it against the live site before building.

## 1. What exists today, and what this replaces

The design doc (Q6 "F") found two half-built tools menus plus one for agents. This screen is the single menu that
replaces the first two and makes the third visible:

- **Corpus extra-analysis switches**: four or five per-corpus checkboxes (`CorpusExtraAnalysis`: boilerplate, term
  triage, named entities, lens matching, requirement signals). Per corpus only, no inheritance.
- **Analysis profiles**: an admin-only ordered list of steps per corpus.
- **Agent tools**: what an LLM may call in a forum session, picked by one label on the forum (`agentProfileLabel`).
  Invisible to users.

Today there is no screen where a person can answer "what can I use in this forum, and who turned it on?".

## 2. What the API gives us, and what it cannot

Each tool in the response has: `key`, `label`, `description`, `kind` (`STANDING_PROCESSOR`, `ON_DEMAND`, `ACTION`),
`layers` (where it may be set), `available`, `state` (ON/OFF), `config`, `source` (`{scopeType, scopeId, label}` or
null), `settableHere`. One call answers "what is on at this forum (or this topic) and where did each setting come
from", walking topic → forum → parent forums.

That is enough for one list at one place. Four things it does **not** give (each has a Follow-up suggestion for corpusminder-spring: gap 1 is item 1, gap 2 is
item 2, gap 3 is item 8, gap 4 is item 3; none needed for the read-only first build):

1. **Standing processors have no truthful state.** Their real switch still lives on the corpus
   (`Corpus.extraAnalyses`); the table is not wired to it until carve 8. The API therefore reports the catalog default
   (OFF) with `source = null` even when the corpus has the processor on. The menu must **not** render On/Off for
   them (§5.3). This is the most important constraint in the screen.
2. **No "what would it be if I reset?"** A row set here has no field saying what it falls back to, so the Revert
   consequence ("returns to On from workspace") needs a second call at the parent.
3. **`settableHere` is chain-wide, not per layer.** At a topic, a tool whose `layers` are FORUM and TOPIC is
   `settableHere = true`; whether it may be set at the layer being *viewed* is `viewedLayer ∈ layers`, which the UI
   computes.
4. **No cost tier** for plain tools (`costTier` exists in the catalog but is not in the response DTO), and **no
   list of the corpora a processor runs on** from the forum's point of view.

## 3. The menu: one list, in kind groups

The same list fragment is used in two places: a **Tools dialog** (this proposal) and the **Tools panel on the
settings page** (#127 / PR #132, §4 there). One fragment, so the two can never disagree about wording.

### 3.1 Standard forum (no sub-forums): one list, no labels about inheritance

```
┌ Tools ────────────────────────────────────────────────────────────── ✕ ┐
│ ▾ On request                                                  (6 of 14 on)│
│  ● On   Research assistant      Answers questions from the corpora…      │
│                                 Set for this forum or a topic            │
│  ○ Off  Fact checking           Not built yet                            │
│  ● On   Corpus keyword search   Keyword search over the corpora…         │
│  ○ Off  Deal calculator         Exact income-property deal math…         │
│  …                                                                       │
│ ▸ Runs on its own (set on the corpus)                         (5 tools)  │
│ ▾ One-off actions                                                        │
│  Re-analyze                     Re-runs analysis after settings change   │
│                                 Runs on a corpus          [ Analyze… ]   │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Group names are plain words, not the enum.** On-demand → **On request**; standing processor → **Runs on its own**;
  action → **One-off actions**. (Enum names appear only in the details of this file.)
- **Order: On request, Runs on its own, One-off actions** (differs from the design doc's standing-first list), because
  On request is the only group a forum or topic can change; the other two are read-only here. Question A in §10.
- Each group is an `oconeco/panel :: panelopen` (collapse and remembered state come free). **Runs on its own** is
  collapsed by default at forum and topic level: nothing in it can be changed there, so it must not push the
  changeable group down. The viewer's choice is remembered.
- **A standard forum shows no source labels at all** (design doc Q7: "one list; no 'inherited from' labels"), and the
  hint text never says "workspace". A leaf sub-forum inside a workspace is *not* standard: it uses the complex form.

### 3.2 Complex workspace: the same list, plus a layer strip and source labels

```
┌ Tools ────────────────────────────────────────────────────────────── ✕ ┐
│ Showing:  [ FAND ]  [ FAND-ETL ]  [ Topic 4412 ]   ← Alt+← / Alt+→       │
│           workspace     forum         topic     (the page you came from  │
│                                                  is selected)            │
│ ▾ On request                                                             │
│  ● On   Research assistant     [from workspace]                          │
│         Set for the workspace, a forum or a topic                        │
│  ○ Off  Compare viewpoints     [off here]                       Revert   │
│         Reverting returns to On, from workspace                          │
│  ● On   Research pack          [set here]                       Revert   │
│         Set for a forum or a topic                                       │
│  ● On   Deal calculator        [default]                                 │
│  ○ Off  Fact checking          Not built yet                             │
│ ▸ Runs on its own (set on the corpus)                                    │
│ ▾ One-off actions                                                        │
│  Re-analyze                    Runs on a corpus (2 here)   [ Analyze… ]  │
└──────────────────────────────────────────────────────────────────────────┘
```

- **One list per layer = one strip.** The strip lists the chain (workspace › forum › topic; only the layers that exist
  for the page you opened from). Selecting a layer shows that layer's effective list, with the chips relative to
  *that* layer. This is "one list per layer" without three lists on screen at once, and needs no new API: each strip
  stop is the same call (`/api/forums/{rootId}/tools`, `/api/forums/{forumId}/tools`, `…?topicId=`).
- **The words come from the shared source label** (PR #132): *set here*, *off here*, *from workspace*, *from
  FAND-ETL* (nearest ancestor by name when it is not the root), *off in workspace*, *from a parent forum* (an
  ancestor the viewer cannot read; the API sends `label = null`, so the name is never shown). This proposal adds **no
  new chip**.
- **Mapping from the API** (no glue beyond this): `source == null` → *default* (needs #132's open question C answered
  "yes, a default chip"; without it the row shows nothing, and that is ambiguous in a 14-row list, so we ask for it);
  `source.scopeId` = viewed place → *set here* (ON) or *off here* (OFF); another scope → *from <label>*, with *off in*
  when `state = OFF`.
- **Revert** appears only on a *set here* / *off here* row. It is quiet, reversible, runs at once with an Undo toast
  (policy P6). The sentence under the row says what it returns to *before* the click.
- **Clicking the pill on an inherited row** writes an explicit value here that is the opposite of the inherited one
  (the rule PR #132 settled: "unset" is never a third click state).

### 3.3 Option kept off the table: a layer matrix

A grid with one column per layer (tool × workspace | forum | topic, each cell a glyph) would show inheritance at a
glance, but it needs all three calls up front, repeats the label problem inside every cell, and does not fit a phone.
Not proposed for the first build; Question C in §10 asks if Sean wants it later.

## 4. "Applies at" hints

Every row says where it can be set, in words, derived from `kind` and `layers`. **The word "layer" never appears in
the UI**, and "workspace" appears only in complex workspaces (design doc Q5/Q7).

| Tool kind and `layers` | Hint, standard forum | Hint, complex workspace | At a layer where it cannot be set |
|---|---|---|---|
| On request, workspace + forum + topic | Set for this forum or a topic | Set for the workspace, a forum or a topic | n/a |
| On request, forum + topic (e.g. research pack) | Set for this forum or a topic | Set for a forum or a topic | n/a: with design option A1 (the root forum *is* the workspace) the root counts as a forum |
| On request, seen at a topic when `TOPIC ∉ layers` | n/a | Set for the workspace or a forum | The pill is replaced by the text "Set at the forum" and a link that selects that strip stop |
| Runs on its own (corpus only) | Runs on a corpus: switch it on the corpus | same, plus "(2 corpora here)" | Always: no pill, links to each corpus |
| One-off action (corpus only) | Runs on a corpus | Runs on a corpus (2 here) | Always: a button, no pill |

Rules for the hint line:

- It is **visible text** under the label, never a tooltip (mobile baseline rule 5: nothing hover-only). The longer
  description is the muted tail of the same row; a hover card on desktop and a tap-to-expand on touch carry the full
  text.
- It is generated by one small function from `kind`, `layers`, the viewed layer and the standard/complex flag, so
  the table above is a test, not prose. (A shared fragment is possible once a second screen needs it: #133's dialog
  uses "the same applies-at wording" for its corpus grouping. Not built here; §9.)
- A tool the catalog marks `available = false` (today: fact checking) is **greyed, last in its group, labelled "Not
  built yet", no pill**. It stays visible because it shows what is planned; Question D in §10 asks if non-admins
  should see it.

## 5. States

### 5.1 Loaded, read-only (first build)

The write path is corpusminder carve 7, not built. Until it is, pills render **disabled** and a visible line under
the title says "Switches can't be changed from this screen yet." (Visible text, not a tooltip.) A disabled pill is
still a `<button aria-pressed>` with `aria-disabled="true"`, so screen readers say On/Off. Every other behaviour in
this file (strip, chips, hints, groups) works read-only.

### 5.2 Loaded, editable

Pill flips at once (optimistic), the chip updates to *set here* / *off here*, an Undo toast appears (policy P6, state
pill rule). A failed save flips the pill back and shows an error toast naming the tool. Viewers who cannot edit this
layer (not a forum admin; corpusminder's `canEditForum`) get the read-only form with the line "Only forum admins can
change these." Standing and action rows are never editable here.

### 5.3 Standing processors (the honest row)

```
 Boilerplate removal    Runs on a corpus: switch it on the corpus
                        fand-docs ↗   etl-logs ↗                 (no pill)
```

No On/Off, because §2 item 1 makes any state we could show a guess. Each corpus name links to the corpus page where
the existing switch lives. When corpusminder carve 8 routes the switches through the catalog and a per-corpus summary
exists, the row can add "On for 1 of 2 corpora" with no layout change.

### 5.4 Other states

| State | What the user sees |
|---|---|
| Loading | The dialog opens at once with the three group headers and one muted "Loading tools…" line each; no spinner overlay |
| Backend error (500, timeout) | One inline row in the dialog, "Couldn't load tools." with **Retry** (`hx-get` on itself); the page behind is untouched. Error pages keep the chrome (as #131) |
| 404 (forum unreadable, topic not in forum) | Same as a forum 404 today: the dialog is never offered, because it opens from a page the viewer can already see. If it still happens (access removed mid-session), the dialog shows "This forum is no longer available to you." |
| Empty group | A one-line `oconeco/empty :: empty`, e.g. "No one-off actions apply here." Never a blank panel |
| No tool is settable at this layer (e.g. a topic when only forum-level tools exist) | The On request panel shows the rows read-only with "Set at the forum", plus an empty-state line above them. Not an error |
| Source forum unreadable | Chip says "from a parent forum"; no id or name appears anywhere, including the link target |
| Topic that sits in several forums | The strip is built for the forum the user came from and says so under the title: "As seen from FAND-ETL". Changing forum changes the list |
| Tool with `config` set | A small "configured" marker; the config itself is not shown or edited here (out of scope until the write carve defines a form) |
| A re-analyze is running | The Re-analyze row shows #133's `job-progress` block under it; this menu does not start or stop jobs |

## 6. Where it opens from

| Entry point | Behaviour |
|---|---|
| **Forum page ☰ menu → "Tools…"** (after Settings) | Opens the dialog on the forum, or on the topic when opened from a topic page. In #131's layout the ☰ already holds Settings and Members; a plain item keeps the header calm and keeps "tools" out of a standard forum's first screen |
| **Workspace rail: "Tools — 3 on · 1 off here"** (the line #131 draws under "Settings from workspace") | The same line is a link that opens the dialog on that workspace or forum. It is the summary, built from the same call |
| **Settings page, Tools panel** (#127) | Same list fragment inline; no dialog. A "Compare in dialog" link is not needed |
| **Command palette / Heuresis "Pages & Actions"** | One **page** entry, "Tools — this forum", keywords "tools switches enable disable turn on off assistant fact check boilerplate analysis", registry section = the forum's. The palette cannot execute anything (rule 6), and opening a dialog is not a job trigger, so it is a page entry, not an ACTION. **Re-analyze** *is* a job, so it keeps #133's ACTION entry ("Analyze corpora"), which opens the analyze dialog and highlights its button. Individual tool toggles never go in the palette (rule 6 lists toggles as excluded) |
| **Key** | `g` then `o` ("options") on a forum or topic page; change if the registry shows `o` taken. It must be registered through `keymap.js` (§4), appear in the `?` overlay, and be listed in the palette entry |

Assumption to confirm: the palette entry is **contextual** (it only exists on a forum or topic page, because it needs
the forum id). Today's registry rules describe route entries without path variables. Whether corpusminder's
registry has a "needs current forum" notion is not verified here: Follow-up suggestion 5.

## 7. Dialog behaviour

- **Non-modal native `<dialog>` (`show()`)**, like Heuresis: the page stays readable, and a change you make shows up
  behind it when the chip summary refreshes. #133's analyze dialog is modal on purpose (stale counts); this one has no
  numbers that go stale. Question B in §10 asks if Sean prefers modal.
- **`Esc` closes** it via `keymap.pushLayer`, returns focus to the opener, never navigates. Size and open/closed
  state are not remembered (it is small and opened from a button); group collapse is remembered through
  `panelStates`.
- **After an HTMX swap** (changing strip stop, Revert, Retry) focus stays on the control just used, or on the strip
  stop when the list was replaced.

## 8. Keyboard and mobile (policy P1, P4, §4, mobile baseline)

**Keyboard**

| Key | Effect |
|---|---|
| `g` `o` | Open the dialog (§6) |
| `↓` `↑` or `j` `k` | Move the row cursor through the tool rows (tables' row-cursor rule applied to a list) |
| `Space` or `Enter` on a pill | Flip it (native button behaviour; no new registration) |
| `r` | Revert the cursor row (only on a *set here* / *off here* row) |
| `Alt`+`←` / `Alt`+`→` | Previous / next strip stop. Same pair as the Heuresis tabs, so one habit covers both dialogs |
| `Ctrl`+`Z` | Undo the last switch (policy §4) |
| `Esc` | Close |

Single letters (`j` `k` `r`) are registered through `keymap.js` and never fire in an input; there are no inputs in the
list, but the strip stops and Revert are buttons, so focus-visible rings apply. Tab order: strip, then rows in reading
order, each row = pill, then Revert, then any link.

**Mobile** (below `lg`):

- The dialog becomes a full-height sheet that fits `100dvh` and scrolls inside (rule 7).
- The strip becomes a horizontal scroller of stops (or a native select when the chain has more than three); never a
  wrapped row.
- Each tool row wraps to two lines: label + pill, then chip + hint. Description is tap-to-expand, because a hover card
  is not reachable. Pills, Revert and links get the 44 px touch target on `pointer: coarse` (padding only).
- No page-level horizontal scroll at 390 px; nothing in the dialog is hover-only.

## 9. Fragments: what is reused, what is not built

| Piece | Used for | Status |
|---|---|---|
| `oconeco/panel :: panelopen` | the three groups; collapse remembered per viewer; "Runs on its own" `defaultOpen=false` | exists |
| `oconeco/empty :: empty` | empty groups, "no tool is settable here" | exists |
| `oconeco/job-progress :: jobProgress` | a running Re-analyze under its row | exists (rules unchanged) |
| `oconeco/button :: btn` | "Analyze…", Retry | exists |
| State pill (`<button aria-pressed>`, policy §3) | the On/Off control | documented, **not a fragment**: markup lives on each app's `/admin/ui-kit` |
| `oconeco/source-label :: sourceLabel(source, from, off)` | every chip in §3.2 | **PR #132, not merged**. This proposal needs its "default" state (#132 question C) |
| `oconeco/cost-chip` | cost tier on rows that have one (research pack today) | **PR #133 recommends it but does not build it** |
| `oconeco/display-mode` (Clean / Detailed) | Clean hides the long description only (label, pill, chip and hint stay) | exists; optional, see Question E |
| native `<dialog>`, HTML `popover` | the container | platform |

**Not used:** `oconeco/table`, `mini-table`, `split`. The rows have no sorting, search, paging or column chooser, and
a group is at most about ten rows. (Table cells can hold a fragment, so a pill inside a mini-table would work; the
card chrome and sort controls are the cost, not the benefit.)

**Nothing new is added to `oconeco-ui-lib` in this PR.** The two reusable pieces this screen wants already have
owners: the source label (PR #132) and the cost chip (#133's follow-up). A third candidate, an `applies-at` hint
fragment, is one pure function plus a line of text; build it only when a second screen needs it (see Follow-up
suggestions). The state pill is the other missing fragment, but it predates this screen (policy §3 says "not a
fragment yet") and this screen is its second adopter; extracting it deserves its own PR so every adopter moves
together.

## 10. Open questions for Sean

Each has a default, used if you stay silent.

**A. Pick one: which group comes first in the list?**
- **A1.** On request, Runs on its own, One-off actions (recommended).
- **A2.** Runs on its own, On request, One-off actions (the design doc's order).

Recommend **A1**: On request is the only group a forum or topic can change, and A2 puts three to five read-only rows
above it. Default if silent: A1.

**B. Pick one: modal or non-modal dialog?**
- **B1.** Non-modal (recommended): the page behind stays readable; matches the Heuresis dialog.
- **B2.** Modal: matches the (re)analyze dialog in PR #133; Esc and focus handling are simpler.

Recommend **B1**: switches save at once and show no numbers that can go stale. Default if silent: B1.

**C. Pick one: do you want a layer matrix (tool × workspace | forum | topic) later?**
- **C1.** No; the strip plus source chips are enough (recommended).
- **C2.** Yes, as a second view for workspace owners auditing many forums.

Recommend **C1**: three calls up front, and it does not fit a phone. Default if silent: C1; ask again after use.

**D. Pick one: who sees a tool that is catalogued but not built yet (fact checking)?**
- **D1.** Everyone, greyed and labelled "Not built yet" (recommended).
- **D2.** Only admins.
- **D3.** Nobody until it works.

Recommend **D1**: it shows where the product is going and costs one row. Default if silent: D1.

**E. Pick one: what does the Clean / Detailed display mode do on this screen?**
- **E1.** Clean hides only the long description; the applies-at hint, chip and pill always show (recommended).
- **E2.** Clean hides description and applies-at hint; Detailed shows both.
- **E3.** The screen ignores display mode.

Recommend **E1**: the hint is the point of the screen and must not depend on a preference. Default if silent: E1.

**F. Pick one: is a standing processor's state "On for 2 of 3 corpora" worth waiting for before shipping?**
- **F1.** Ship now with no state on those rows (recommended; §5.3).
- **F2.** Hold the Runs-on-its-own group until corpusminder can report real per-corpus state.

Recommend **F1**: showing the catalog default would be wrong today, and showing nothing is honest. Default if silent: F1.

## 11. Build order (if approved)

1. The list fragment plus controller wiring, read-only, against the live `GET /api/forums/{id}/tools`: group panels,
   hint function with its table as a test, standard form only. Entry from ☰ and `g` `o`.
2. Complex form: layer strip, source chips (needs PR #132 merged), *default* chip, read-only.
3. Palette page entry and rail summary line (needs PR #131's rail).
4. Write path (corpusminder carve 7): pills enabled, Revert, Undo, error toast.
5. Re-analyze row wired to PR #133's dialog and cost chip.

Each step ships alone.

## Findings

- **The API's standing-processor state is not the real state** (see §2 item 1). Anyone building a quick table from the
  response would show "Off" for a processor that is running on the corpus.
- **With design option A1 the workspace is a root forum**, so settings written at the workspace are stored as FORUM
  rows; the `WORKSPACE` scope exists in the enum but nothing resolves it. The catalog's `layers` still lists
  WORKSPACE for most on-demand tools. The UI therefore treats WORKSPACE and FORUM as "forum" until the backend says
  otherwise (§4).
- **`settableHere` can mislead** (§2 item 3).

## Follow-up suggestions

1. **A forum owner cannot see what a "Runs on its own" tool is doing on their corpora** — the API reports the catalog
   default for standing processors. **Do:** in corpusminder-spring, add a per-corpus summary to the tools response
   (`corpora: [{id, label, state}]` on STANDING_PROCESSOR rows) once carve 8 lands. *(Where: `EffectiveToolDto`,
   `ToolSettingsService`.)*
2. **"Reverting returns to On, from workspace" needs a second call today.** **Do:** add `inherited: {state, source}`
   to each tool when it is set at the viewed place. *(Where: `EffectiveToolDto`.)*
3. **The cost label has nothing to read for most tools.** **Do:** add `costTier` (already in `ToolDefinition`) to
   `EffectiveToolDto`. *(Where: `dto/ToolDtos.kt`.)* Needed by #133's cost chip as well.
4. **Settings stored at a workspace are stored as which scope type?** **Decide:** carve 7 writes FORUM rows on the
   root forum (matches option A1; UI treats the root as a forum) or starts using the WORKSPACE scope type (then
   `layers` hints must change). Recommend FORUM rows. Needs corpusminder to answer before carve 7.
5. **The palette needs a contextual entry** ("Tools — this forum"). **Decide:** does the registry get a "needs the
   current forum" kind, or does the entry live under the forum page's ☰ only? Recommend a contextual entry; default
   if silent: ☰ and `g` `o` only.
6. **Every screen that shows an "applies at" line would otherwise carry its own copy of the wording**, so the
   tools menu, the settings Tools panel and #133's corpus grouping could drift apart. **Do:** once step 1 above has
   shipped and #133's corpus grouping needs the same words, move the function into the lib with a table-driven
   test. *(Where: new `oconeco/applies-at` in `oconeco-ui-lib`.)*
7. **Two screens would show On/Inherited/Off pills that look alike but are built separately, so a builder fixing one
   misses the other.** **Do:** after this screen and corpusminder#2710 both use the pill, extract policy §3's pill
   into `oconeco/state-pill` with a render test. *(Where: `oconeco-ui-lib`, policy §3.)*
8. **The tools list cannot say whether a tool may be changed at the layer being viewed**, so the UI has to
   guess from `layers` and can show an editable control that the server then refuses. **Do:** in corpusminder-spring,
   make `settableHere` per layer: either compute it against the viewed scope rather than the whole chain, or add
   `settableAt: [scopeType]` to each tool. *(Where: `EffectiveToolDto`, `ToolSettingsService`; §2 gap 3.)*

## Decision log (for policy §12, only if Sean accepts)

| Date | Decision | Why |
|---|---|---|
| (pending) | Tools menu is one list fragment shown in a non-modal dialog and in the settings page's Tools panel; standing processors show no state until corpusminder reports it | one wording for both places; the API cannot truthfully say On/Off for corpus-level processors |

— drafted by claude
