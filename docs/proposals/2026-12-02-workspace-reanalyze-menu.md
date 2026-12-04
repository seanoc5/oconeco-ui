# (Re)analyze menu: three cost groups, dry-run before anything runs — 2026-12-02

**Status: proposal, open questions in §10 for Sean.** Not policy. Screen 5 of the workspace UI brief
(oconeco-ui#33, issue #129); the other screens have their own proposals.

Builds on: corpusminder-spring `docs/design/workspaces-and-tools.md`, section "First cut at
(re)analyze as a menu" (defaults approved by Sean 2026-11-08); policy §5 "Long-running job status"
(oconeco-ui#72); policy §8 rule 6 (page actions: find, never execute); policy P6 (confirm only
irreversible or outward-facing actions).

corpusminder builds the jobs and the dry-run API; this repo owns the look and the interaction.
Nothing here changes corpusminder-spring. The dry-run endpoint does not exist yet (§8).

## 1. Today, and what is missing

Re-running analysis is a scatter of admin pages and batch jobs, each with its own button and its own
status line. None says how many documents it will touch, how long it will take, or whether it calls
an LLM, before it runs. Someone who wants "re-do the sentences for this corpus" must know which
admin page owns that job.

No "today" screenshot is attached: the capture script (`tests/screens/ux-shots.js`) needs the
`ux-bot` credentials file and Playwright installed, and neither exists in this worker's sandbox.
The baseline is the admin job pages the design doc names, not a single screen, so a screenshot
would show one of several.

## 2. The idea in one picture

An **Analyze** button on the forum page opens one dialog with three groups in rising cost. Ticking
actions and pressing **Check** shows, per action, how many documents it would touch, roughly how
long it takes, and its cost label. Only then can you press **Run**. Running jobs live in the same
dialog, one place.

```
Forum page (/forums/{id}), page-actions band:
 [ Edit ] [ Share ] [ Analyze ▾ · 2 running ]            <- opens the dialog; chip links to Running

┌ Analyze the corpora in "Housing" ─────────────────────────────── [Choose] [Running 2] ✕ ┐
│ Corpora   ☑ Zoning minutes (4,120 docs)   ☑ Council packets (860 docs)                 │
│                                                                                        │
│ ▾ 1  Refresh what is stored                                    cheapest · rules only   │
│   ☐ Re-extract text                          RULE            ·                         │
│   ☐ Re-chunk   (•) paragraphs ( ) rolling sentence windows ( ) whole document  RULE   │
│   ☐ Re-embed                                 RULE*           ·                         │
│   ☐ Re-index to Solr   ☐ repair mode only    RULE            ·                         │
│ ▾ 2  Re-read the text                                          language processing     │
│   ☐ Sentences and tags                       CLASSICAL_NLP   ·                         │
│   ☐ Named entities (NER)                     CLASSICAL_NLP   ·                         │
│   ☐ Boilerplate re-flagging                  RULE            ·                         │
│ ▾ 3  Re-judge                                                  up to LLM · costs money │
│   ☐ Concept hits and lenses                  RULE            ·                         │
│   ☐ Term triage refresh                      RULE → LLM      ·                         │
│   ☐ Quantification                           LLM        ⚠ uses an LLM                  │
│   ☐ Distinctiveness                          RULE            ·                         │
│   ☐ Discourse and heterodox scoring          RULE → LLM      ·                         │
│   ☐ Stakeholder and place mentions           CLASSICAL_NLP   ·                         │
│ ─────────────────────────────────────────────────────────────────────────────────────  │
│ Nothing ticked.                                              [ Check ]  (disabled)     │
└────────────────────────────────────────────────────────────────────────────────────────┘
```

The `·` column is empty until you press **Check**; it then fills in (§4).

\* **Re-embed** sits in group 1 because the design doc puts it there, but a model computes it. The
tier vocabulary has no value for that, so the label shows RULE and the question is open (§10, F3).

Action names and tiers above are the **design doc's grouping plus my reading of which tier each
existing job has**. The UI never hard-codes a tier: the dry-run response carries `costTier` per
action and the label is drawn from it, so a mistake in this table is a backend data fix, not a UI
change.

## 3. The three groups

Each group is a `panel` (collapsible, the group heading is the panel title; the heading line on the
right is the group's cost summary). All three start **open** on the first visit; collapsed state is
remembered per user through the existing panel prefs (`panelStates`), keyed `analyze-g1..g3`.

| Group | Cost label on the heading | Actions | Tier of each action |
|---|---|---|---|
| **Refresh what is stored** | cheapest, rules only | re-extract text; re-chunk (paragraph, rolling sentence windows or whole document; one radio, default = the corpus's current setting); re-embed; re-index to Solr (with a "repair mode only" checkbox: the parity checker's repair mode) | RULE |
| **Re-read the text** | language processing | sentences and tags; named entities (NER); boilerplate re-flagging | CLASSICAL_NLP, boilerplate RULE |
| **Re-judge** | up to LLM, costs money | concept hits and lenses; term triage refresh; quantification; distinctiveness; discourse and heterodox scoring; stakeholder and place mentions | RULE up to LLM, mixed per action |

A group's heading label is the **highest tier among its rows**, so a group never reads cheaper than
its most expensive row. "RULE → LLM" on a row means the action runs rules first and calls an LLM
only for what the rules cannot decide; the dry-run says how many items would reach the LLM (§5).

Why three panels and not one flat table: the order *is* the information. Cheap work is above
expensive work, so scanning down the dialog is scanning up in cost. A flat sortable table would
hide that, and nothing here needs sort, paging or column choice (so the full `oconeco/table` and its
bulk-action bar are not used; a row is a checkbox, a name and a label, drawn as a small static
`<table>` inside the panel body).

### Cost label (the tier chip)

One chip per row and per group heading, always **text plus shape, never colour alone**:

| `StepCostTier` | Chip text | Plain-words hint (tooltip and `aria-label`) |
|---|---|---|
| `RULE` | `RULE` | "Rules only. Fast, no model calls." |
| `CLASSICAL_NLP` | `NLP` | "Language processing on this server. Slower, no LLM." |
| `LLM` | `LLM` + ⚠ | "Calls an LLM. Takes longer and may cost money." |

The raw enum is on the chip (text `RULE`, `NLP`, `LLM`) so it matches what the backend, the Tools
menu (screen 4) and the answer-key scorer already call these. Plain words come from the hint.

## 4. The dry-run is the confirm step

Policy P6 says reversible actions run at once with Undo, and a confirmation dialog is for
irreversible or outward-facing ones. Re-analysis **replaces derived data** (chunks, tags, scores)
and the LLM rows spend money, and a re-run cannot be undone by Ctrl+Z. So it is confirmed, but
**the confirmation is the dry-run result itself, not a second "Are you sure?" dialog**.

Flow:

1. Tick actions (nothing is ticked by default; LLM rows are never ticked for you).
2. **Check** (`Ctrl+Enter` while the dialog has focus; this key only ever checks, never runs). Only the table region shows a loading
   indicator (policy "loading indicator on the table only"); the dialog stays usable.
3. The `·` column fills in and the footer becomes the confirm bar:

```
│ ☑ Re-chunk  paragraphs   RULE   would touch 4,980 documents · ~6 min                    │
│ ☑ Sentences and tags     NLP    would touch 4,980 documents · ~38 min                   │
│ ☑ Quantification         LLM ⚠  would touch 312 documents · ~25 min · ~1,900 LLM calls  │
│       ⚠ Uses "gpt-oss-20b" (from this workspace). May cost money. [Change model]        │
│ ☐ Distinctiveness        RULE   nothing to do: 0 documents would change                 │
│ ──────────────────────────────────────────────────────────────────────────────────────  │
│ 3 actions · 4,980 distinct documents · ~69 min · 1 uses an LLM  [ Back ] [ Run 3 actions ] │
```

- Counts are **per action across the ticked corpora**; the footer total counts each document once ("distinct documents"), not the sum over actions; a per-corpus breakdown opens from the count
  (a plain disclosure, so the default stays one line per action).
- Times are labelled with `~` and come from the server's estimate. If the server has no estimate
  for an action it shows the count only, never an invented time.
- The **Run** button names what it will do ("Run 3 actions"), so the last thing read before the
  click is the size of the job. Changing a tick, corpus or radio yourself after a Check drops back to the
  pre-Check state (the numbers no longer describe the selection); nothing runs from stale numbers. (The system unticking a 0-document row after a Check is not a change you made, so it keeps the Check.)
- If the numbers changed between Check and Run (documents arrived, a job finished), the server
  recomputes at launch and, when any action grew by more than 10% or any LLM count grew at all, it
  refuses and returns the new numbers. The dialog shows "Counts changed since you checked" and the
  new table, and Run needs a second press. (The 10% is a guess; see §10, F5.)

## 5. LLM cost notes

Every row whose tier is `LLM` or "RULE → LLM", and the footer when any such row is ticked, carries a
note built from the dry-run response:

- **Which model**, and **where that choice comes from** ("from this workspace / set on this forum /
  default"), using the same source labels as the settings screen. The design doc says this group
  needs the "nearest-wins LLM choice": the nearest forum in the tree that sets a model wins.
- **How big**: "~1,900 LLM calls" (or tokens, whichever the backend can supply), and for
  "RULE → LLM" rows how many items the rules could not decide ("rules settle 11,200; ~1,900 go to
  the LLM").
- **Money**: shown only when the chosen model has a price on file (a hosted model). For a local
  model it says "runs on this server, no per-call charge" and time is the cost. Never a made-up
  dollar figure.
- **No LLM available**: the row cannot be ticked. It says "No LLM is set for this forum" with a link
  to the settings screen's LLM setting (screen 3). This is an `empty` state, not an error.
- The `⚠` and the words "Uses an LLM" are on the row **before** Check as well, so the cost class is
  never a surprise the dry-run springs.

## 6. Running jobs: one place

The **Running** tab of the same dialog, and a chip on the Analyze button ("2 running"; the chip links
straight to that tab with `?analyze=running`).

```
┌ Analyze the corpora in "Housing" ────────────────── [Choose] [Running 2] ✕ ┐
│ Sentences and tags · Zoning minutes                                          │
│   Running  Tagging   1,204 of 4,120 (29%)  ████░░░░░░░                       │
│   Elapsed 6 min · 190/min · ETA 15 min · last checked 14:02:11               │
│ Quantification · Council packets                                             │
│   Running  ⚠ No progress for 2 min 10 s: this job may be stuck.              │
│ ── Finished ──                                                               │
│ Re-chunk · Zoning minutes   Done  Took 4 min   View results                  │
└──────────────────────────────────────────────────────────────────────────────┘
```

- Each job is exactly one `oconeco/job-progress :: jobProgress(id, job)` block, with a heading line
  above it (action name · corpus). The progress block, polling (about 5 s, outer-swap), stall
  warning, ETA and the "last checked" proof of life are all the fragment's; this screen adds no
  progress logic. That is the policy #72 rule.
- Ordering: running first (oldest start first), then finished/failed, newest first. Finished jobs
  stay listed for the session, with the fragment's results link, and the existing `job-finished`
  toast still fires for the person who started it.
- After **Run**, the dialog switches to Running and puts focus on the first new job's heading.
- Jobs started by someone else on the same corpora show too (the dry-run's "already running" rows
  link to them), marked "started by <name>".
- **Cancel** is not drawn until the backend has it (see Follow-up suggestions): a button that cannot work is
  worse than none.

### A running job and the Choose tab

An action that already has a running job on a ticked corpus cannot be ticked again: the row says
"Already running on Zoning minutes" with a link to its block on the Running tab. This stops a
double-click or a second admin from queuing the same job twice.

## 7. States

| State | What the person sees |
|---|---|
| Closed | Analyze button; "· N running" chip only when N > 0 |
| Choosing, nothing ticked | Rows enabled, Check disabled with "Tick at least one action" next to it |
| Checking | Loading indicator on the table region; ticks locked until the answer arrives |
| Checked | Numbers per row, confirm bar, Run enabled |
| Checked, an action has 0 documents | Row is unticked automatically and greyed, "nothing to do: 0 documents would change", cannot be run (the footer counts only the ticked rows); if every ticked row is 0, Run is disabled and the bar says "Nothing to do" |
| Stale after Check | Any tick, corpus or radio change made by the user returns to Choosing; the system's own untick of a 0-document row does not; Run refuses stale numbers (§4) |
| Dry-run failed | An error row in the table ("Could not check: <short reason>") and a Retry link; ticks kept |
| No LLM | LLM rows disabled with the §5 message |
| Already running | Row disabled with a link to the job (§6) |
| No permission | The Analyze button is absent for a viewer who cannot analyse the corpus. Where it is shown to someone who can analyse some corpora and not others, the unavailable corpora are listed greyed with "you can't analyse this corpus". (Today the backend rule is "corpus owner or admin"; the UI asks the server per corpus and never guesses.) |
| Running | Running tab (§6) |
| Failed job | The fragment's error summary; the heading line shows a Re-run link that returns to Choosing with that action ticked |
| Narrow viewport | §9 |

### Standard vs complex forums

- **A forum with one corpus** (the common case): no Corpora row at all; the title is "Analyze this
  corpus". The word "workspace" never appears.
- **A forum with several corpora:** the Corpora row is a checkbox list, all ticked.
- **A workspace (has sub-forums):** the Corpora row groups corpora under their forum, with a
  tri-state checkbox per forum, all ticked by default ("analyze the corpora in this forum" means
  this forum and below). It uses the same "applies at" wording as the Tools menu (screen 4). The
  dialog title still says "the corpora in <forum label>"; "workspace" is not used.

## 8. Fragments, and what is new

Existing `oconeco-ui-lib` pieces used:

| Piece | Used for |
|---|---|
| `oconeco/panel :: panel` (collapse, remembered state) | the three group panels; the running-jobs panel |
| `oconeco/button :: btn` | Check, Run, Back, with the `Ctrl+Enter` hint via `data-keymap-hint` |
| `oconeco/job-progress :: jobProgress` | every running or finished job, unchanged |
| `oconeco/empty :: empty` | "nothing to do", "no LLM set", "no jobs running", "can't analyse this corpus" |
| native `<dialog>` | the container (policy: native dialog for modals), opened with `showModal()` (unlike the omnibar dialog) so the numbers cannot go stale behind a page you keep editing |
| `keymap.js` | `Ctrl+Enter` (Check only; Run has no key), `Esc` (via `pushLayer`) |
| page-action registry entry (policy §8 rule 6, `kind=ACTION`) | "Analyze corpora" in the palette: it opens the dialog and highlights the button, and never starts a job |

Not used: `oconeco/table`, `mini-table` (no sort, search, paging or column chooser; fixed short
rows), `split` (one column), `display-mode`.

### One reusable piece I recommend, not in this PR

A **cost chip** fragment (`oconeco/cost-chip :: chip(tier)`) rendering the §3 chip and its hint
from a `StepCostTier` value. Screen 4 (Tools menu: standing, on-demand, actions) needs the same
label, and the omnibar's Ask tab will want it for "this costs an LLM call". This PR is
proposal-only because the chip's wording and colours are an open question (§10, F4); building it
before Sean picks would mean rebuilding it. See Follow-up suggestions.

### Backend this screen needs (not built; mocked here against the design doc)

The design doc says the new backend work is "the dry-run, the cost label and one place to see
running jobs"; each action's job already exists (backend item 10).

- **Dry-run:** `POST /forums/{id}/analyze/dry-run` with the ticked action ids, any option (the
  chunking mode) and corpus ids → per action and per corpus: `documentCount`, `estimatedSeconds`
  (nullable), `costTier`, `alreadyRunningJobId` (nullable), and for LLM tiers `llm` =
  `{model, source, estimatedCalls, pricePerCall (nullable)}`; or `blockedReason`.
- **Launch:** `POST /forums/{id}/analyze` with the same body plus the checked totals; returns the
  job ids, or 409 with the new numbers (§4).
- **Running jobs:** `GET /forums/{id}/analyze/jobs` returning the forum's jobs (running first),
  each with the poll URL that `JobProgress` already expects.

Shapes are a suggestion for the backend issue, not a contract.

## 9. Keyboard and mobile

Keyboard (policy P4, §4; no new global key and no raw `keydown` listeners):

- Open: palette entry "Analyze corpora" (§8 rule 6), or Tab to the button.
- In the dialog, Tab follows reading order: corpora, group 1, 2, 3, then the confirm bar.
- `Space` toggles the focused checkbox; arrow keys move within the chunking radio.
- `Ctrl+Enter`: Check only. **Run has no shortcut**: it needs a click or Enter on the focused button, so a double key press can never launch jobs (LLM ones included) unread. `Esc` closes through `keymap.pushLayer`, and closing never cancels running jobs.
- Focus after Check lands on the confirm bar's heading; after Run, on the first new job's heading.
  A screen reader hears the summary line, because the confirm bar is `aria-live="polite"`.
- The poll swap replaces job blocks, not the dialog, so focus is never lost to a poll.

Mobile (policy mobile-safe baseline, rules 2, 5, 7):

- The dialog fits `100dvh` and scrolls inside; the confirm bar is sticky at the bottom.
- Below `md`, a row stacks: checkbox and name on line 1, chip on line 2, the dry-run numbers on
  line 3. Rows are ≥ 44 px tall on coarse pointers (padding only).
- Tooltips are not the only way to the plain-words hint: the chip text itself is visible, and a
  tap on a chip opens the hint (no hover-only content).
- No page-level horizontal scroll at 390 px; the corpus list wraps.

## 10. Open questions for Sean

**F. Pick an answer for each (default if silent is given).**

- **F1. Dialog or its own page?** Dialog (this proposal): stays on the forum page, URL
  `?analyze=choose|running` so it can be bookmarked or shared (P7). Alternative: `/forums/{id}/analyze`
  as a page, easier to link and to grow, but a new route (the design doc says no new route for the
  workspace root, not for sub-pages). Default: dialog with `?analyze=`.
- **F2. Confirm only when it matters?** This proposal always shows the dry-run before Run. A small,
  RULE-only selection (say under 500 documents and no LLM) could run on one click with an Undo-style
  toast, but re-analysis overwrites data and Undo would need the backend to keep the old results.
  Default: always check first.
- **F3. Where does re-embed sit, and what is its tier?** The design doc puts it in group 1 (RULE).
  It computes with a model, so it can be slow on a big corpus. Options: (a) leave it in group 1
  labelled RULE, (b) move it to group 2 as NLP, (c) ask corpusminder to add a tier. Default: (a),
  and flag it to the backend (I do not edit corpusminder).
- **F4. Chip wording and colour.** `RULE` / `NLP` / `LLM ⚠` with neutral / neutral / warning
  colour, or plain words ("Rules", "Language processing", "LLM")? Default: the enum words,
  because the backend, Tools menu and scorer already use them; plain words in the tooltip.
- **F5. How strict is "counts changed"?** Refuse and re-confirm when an action grew by more than
  10% or any LLM count grew. Stricter (any change) is noisy on a live corpus; looser can
  surprise. Default: as written.
- **F6. Who can run it?** Today the rule is corpus owner or admin. Should a forum's members with a
  helper role (POWER_USER) be able to run the RULE and NLP groups but not the LLM group? Default:
  owner or admin only for everything, until you say otherwise.
- **F7. Should group 3 LLM rows be capped?** e.g. a hard stop when the estimate exceeds some number
  of calls, with an admin override. Default: no cap, only the warning.

## 11. Build order (if approved)

1. Backend: dry-run, launch and jobs-list endpoints over the existing jobs (backend item 10).
2. `oconeco/cost-chip` fragment with a render test (small; shared with Tools menu).
3. The dialog on the forum page: Choose tab and the dry-run, against a stub controller.
4. Running tab (job-progress blocks, button chip, palette ACTION entry).
5. Workspace corpus grouping (needs the forum scope read model, already merged).

Each step ships on its own.

## 12. Follow-up suggestions

1. **Backend has no way to preview a re-analysis.** Without it the menu cannot show counts or time.
   **Do:** file a corpusminder-spring issue for the dry-run, launch and jobs-list endpoints in §8
   (backend item 10 of the design doc), with `costTier` per action in the response.
2. **Cost labels will be needed on three screens.** **Do:** add `oconeco/cost-chip :: chip(tier)`
   to `oconeco-ui-lib` with a render test, after Sean answers F4.
3. **Running jobs cannot be cancelled.** **Do:** ask corpusminder whether its batch jobs can be
   stopped from the API; the Running tab then gets a Cancel button.
4. **Re-embed has no honest tier.** **Decide:** F3 above.

— drafted by claude
