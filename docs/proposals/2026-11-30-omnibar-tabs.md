# Omnibar as a tabbed search dialog (IntelliJ "Search Everywhere" style) — 2026-11-30

**Status: decided; build steps 1 and 2 (Content, Records) shipped 2026-12-01 and step 2b (Web tab) shipped 2026-12-05 (policy §7); the Method checkbox ("Meaning, not just words") is NOT built: the omnibar search endpoint has no semantic field yet (waiting on a corpusminder-spring change). Q1–Q6 answered by Sean 2026-11-30 (see §5).** Policy §7 now carries the rules
for step 1; later steps are built from §4 below, one PR each.

Builds on: policy §7 (omnibar modes), §8 rule 6 (page actions, decided 2026-11-30), oconeco-ui#119
(palette ACTION entries + `highlight.js`). Prompted by Sean, 2026-11-30:

> "I find the current DDLB unintuitive. It keeps the lefthand 'type selector' obtuse, and hard to
> see/grok." … "different keys open the same 'omni-search' but with different defaults/modes" …
> "I like the modeless dialog, and detaching from the current top/center search box" … "have a
> basic/easy default UI/UX, pick one of the above, with default 'all things in this channel', but
> also allow an adventurous 'newbie' to filter farther".

## 1. The problem with today's omnibar

- The mode lives in a small chip at the input's left edge (⌘ Command ⌕ Search ✦ Ask). You cannot see
  the other choices without opening a menu or pressing Tab, so "what am I searching?" is hidden.
- The results are a dropdown under the header input: fixed width, short, and not resizable. Search
  results with snippets and grouped records outgrow it.
- Discover already has the richer controls (channels 1–8, corpus picker), but it is a separate page,
  so the omnibar and Discover feel like two different tools.

## 2. Proposal

One **search dialog**, opened by every search key, each key landing on a different tab. The header
input stays as a launcher (click or type into it → the dialog opens with that text).

```
┌ All │ Pages & Actions │ Content │ Records │ Concepts │ Chats │ Web │ Ask ── ☐ Meaning  ⧉ ┐
│ Scope: [Forum: FAND ▾] [Lens: OconEco ▾]                                   [Filter ▾]  │
│ 🔍 refactor_                                                                           │
│ Suggest refactor  R                                         Actions │ Concept Builder  │
│ Concept Builder                                                     Research           │
│ …                                                                                      │
│ Ask the LLM how to split or move a node                 Open in Discover ⧉   Enter ↵   │
└──────────────────────────────────────────────── drag edges to resize; size remembered ─┘
```

### 2.1 Tabs: what you are looking for

| Tab | Finds | Source today |
|---|---|---|
| **All** | Screens and actions first, then records and content; never switches to Ask by itself (Q5) | auto mode + `/api/v1/query/omnibar` |
| **Pages & Actions** | Screens and page actions (rule 6: open and point, never run) | `/api/nav/palette` (ACTION kind, #119) |
| **Content** | Documents and passages in the corpora | omnibar Search groups / Discover channel 2 |
| **Records** | Forums, topics, questions, answers, comments | `/api/nav/palette/entities` (+ shorthand) |
| **Concepts** | Concept nodes in the lenses you can see | Discover channel 5 |
| **Chats** | Your past LLM chat and Ask sessions | (new, small: list endpoint over agent sessions) |
| **Web** | External engines (Brave etc.) | today's Web toggle / channel 1 |
| **Ask** | Not a list: the question goes to the agent, answer in the side panel | today's Ask mode |

An app shows only the tabs it has endpoints for, through the same `data-omnibar-features` switches as
today: SAMlytics and civicstrata get **All** and **Pages & Actions** only.

### 2.2 Scope: where to look

A row of pickers under the tabs, shown only on tabs where it applies: **Forum** (today's
search-context pill) and **Lens** (concept hierarchy). Default: the page's current context, else
"Everything I can see".

### 2.3 Method: how to match (header checkbox, not a tab)

Semantic search and RAG are *ways of searching*, not *things to find*. So, as in IntelliJ's header
checkboxes: **☐ Meaning, not just words** (semantic, Discover channel 4) on Content and Concepts.
RAG stays inside **Ask**.

### 2.4 Filter: for the adventurous newbie

`Filter ▾` on the right of the scope row opens per-tab checkboxes, all ticked by default, for example
Records: ☑ Forums ☑ Topics ☑ Questions ☑ Answers ☑ Comments; Content: ☑ Documents ☑ Passages ☐ Only
mine. The easy path never needs it: pick a tab, get everything in it.

### 2.5 Keys: one dialog, different starting tabs

| Key | Opens on | Today |
|---|---|---|
| `Ctrl`+`K` | the last tab used; All the first time (Q3) | Command, frozen |
| `/` | All, auto mode | same |
| `Ctrl`+`J` | Ask | same |
| `Ctrl`+`Shift`+`F` | Content | Search mode |
| `g f` / `g t` / `g q` / `g a` / `g c` | Records, prefilled | same |
| `Alt`+`←` / `Alt`+`→` in the dialog | previous / next tab | (Tab cycles modes) |

No new global key is needed. `Alt`+letter is reserved by `keymap.js`, so tab switching uses
`Alt`+arrows (Q4). The prefixes `>` `?` `#` keep working and jump to Pages, Ask,
Content.

### 2.6 The dialog itself

- Centred, opened as a non-modal `<dialog>` (`show()`, not `showModal()`), so the page stays
  readable behind it; `Esc` or a click outside closes it (as today, never navigates).
- Draggable by its tab strip, resizable from its edges; size and position saved per user through the
  existing panel prefs endpoint (`PanelState`, as `split.js` does). No localStorage.
- `⧉` (top right, IntelliJ's "open in tool window") = **Open in Discover** with the query, tab,
  scope and method carried over: Discover becomes the dialog's "full page" view, not a rival tool.
- Footer: the highlighted row's summary on the left, the Enter hint on the right (as in IntelliJ).

## 3. Naming

Discover's existing **channels** (`QueryChannel`: 1 Full-text/web, 2 Solr, 3 RAG/Chat, 4 Semantic,
5 Concepts, 6–8 other apps) are mostly *how* to search, not *what*. Calling these tabs "channels"
would give the word two meanings. Decided (Q2): the tabs carry the working title **Heuresis** until a
production name is chosen; **Scope** for where, **Method** for how. Discover keeps "channels" for its own checkboxes, and the
dialog's `⧉` translates tab + method into Discover channel numbers.

## 4. Build order (if approved)

1. Dialog shell: launcher input, `<dialog>`, resize + saved size, tab strip with only today's three
   modes mapped to tabs (All, Pages & Actions, Ask). No new endpoints.
2. Content and Records tabs over the existing search endpoints (done). 2b: Web tab and the Method checkbox.
3. Scope row (Forum, Lens) and `⧉` → Discover hand-over.
4. Concepts and Chats tabs (Chats needs one small list endpoint in corpusminder).
5. Filter menus per tab.

Each step ships on its own; §7 is rewritten at step 1 with a decision-log row.

## 5. Questions and Sean's answers (2026-11-30)

- **Q1.** Tab set and order as in 2.1? (Chats and Web are the least certain.)
  **Decided: yes, as proposed.** Chats still waits for build step 4.
- **Q2.** Naming as in §3 (tabs unnamed, Scope, Method), or a group word for the tabs?
  **Decided: Scope and Method as proposed, and the tabs get an obscure working title** that reads
  plainly as "not the production name", to be replaced later. Working title: **Heuresis** (Greek
  εὕρεσις, "finding, discovery"; same root as *eureka* and *heuristic*). Code uses `heuresis` in ids
  and data attributes (e.g. `data-heuresis-tab="content"`) so a rename is one search-and-replace.
  Runners-up if Sean prefers: *Vestigia* (Latin, "tracks, traces") or *Sonda* (Spanish/Italian, "probe").
- **Q3.** `Ctrl`+`K`: always All, or the last tab used (IntelliJ remembers)?
  **Decided: the last tab used** (saved with the dialog's size and position; All on first use).
- **Q4.** Tab switching: `Alt`+arrows, or keep `Tab` cycling as today?
  **Decided: `Alt`+`←` / `Alt`+`→`.** `Tab` moves focus between the dialog's controls.
- **Q5.** Should "All" keep the auto-mode classifier (§7) choosing Search/Ask by itself, or only list
  and leave Ask to the Ask tab?
  **Decided: All only lists.** Asking means the Ask tab, `Ctrl`+`J`, or the `?` prefix; the v1
  classifier no longer switches modes by itself.
- **Q6.** Keep the header dropdown as a quick-results preview while typing, or always open the dialog?
  **Decided: always open the dialog.** The header input is a launcher only; there is one place for results.
