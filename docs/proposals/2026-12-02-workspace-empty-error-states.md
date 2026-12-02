# Workspace empty and error states, including "too many goggle rules to combine" — 2026-12-02

**Status: proposal, open questions for Sean in section 8. Not policy.** Answers oconeco-ui#130 (item 7 of #33; parent epic seanoc5/corpusminder-spring#2003).

Builds on the corpusminder design doc `workspaces-and-tools.md` (https://github.com/seanoc5/corpusminder-spring/blob/master/docs/design/workspaces-and-tools.md, defaults approved by Sean 2026-11-08): Q3 "Goggle conflicts" (the size-cap case), Q6 (tools), Q7 (when the layering is hidden). Policy section 5 (empty states say why; an error row instead of a blank table; one-line empty sections) and the mobile baseline apply.

The four sibling screens, read from their PR branches on 2026-12-02:

- **Home** (#131, `docs/proposals/2026-12-02-workspace-home.md`): states table in its 2.5.
- **Settings** (#132, `docs/proposals/2026-12-02-workspace-settings.md`): states table in its section 6, plus the `oconeco/source-label` fragment.
- **Re-analyze** (#133, `docs/proposals/2026-12-02-workspace-reanalyze-menu.md`): states table in its section 7.
- **Tools menu** (#128): not written yet. Its states below come from the design doc's Q6 and are **provisional**.

This page does not redo those tables. It does three things the siblings cannot do alone: (1) puts every state in one list so wording can be checked against the rules in section 1, (2) says which fragment renders each, and (3) fills the one gap in the fragments (section 5, a new `notice` variant, built and tested in this PR).

**Screenshots:** none. `tests/screens/ux-shots.js` needs the ux-bot credentials file, which this worker does not have (same as the siblings). Empty and error states are mostly not on screen today, so there is little "today" to capture; the mock in section 5 is the only picture.

## 1. The rules every message here must keep

1. **The word "workspace" never appears for a person with no workspace.** A standard forum's page, and every message on it, says "forum" or nothing. Complex pages may say "workspace" only where the siblings already do (source labels such as "from workspace", the root's own heading note); empty and error lines do not add new uses.
2. **No umbrella word.** Never "items", "spaces", "areas" or "collections" for workspace, forum, corpus and topic together. Each line names the one thing it means ("No topics yet", "No corpora attached").
3. **An empty line must not reveal what the viewer cannot read.** No "and 2 you cannot see", no count that includes hidden forums, no name of an unreadable ancestor (settings uses "a parent forum"). A reader who can see nothing is told the page is unavailable, never that something is hidden.
4. **Say why, then offer one thing.** Each state has one message in plain words and at most one action. When filters caused it, the message names them and the action is "clear filter".
5. **Every error says what is still fine.** The failing panel shows the error; the header, breadcrumb and other panels still render. Error pages keep the app chrome.
6. **Glyph plus word, never colour alone.** Errors and warnings carry a glyph and a (screen-reader) word; neutral-coloured empties carry neither.
7. **Numbers come from the server.** Counts and limits in a message (rules, caps) are passed in, never typed into a template. Where a backend value does not exist yet, the table marks it as mocked (section 7).
8. **Writes that fail are visible in the row.** An inline message with a retry in the row that failed, never a toast alone (a toast disappears, the row stays wrong).

## 2. The fragments, and what renders what

| Short name | What it is | Used for |
|---|---|---|
| **E** | `oconeco/empty :: empty(message, null, …)`, one muted line, no action | An empty section with nothing to offer |
| **EA** | `empty` with `actionLabel` + `actionHref` (a link) | Empty, and one place to go (Add, Open settings) |
| **EH** | `empty` with `actionLabel` + `actionHxGet` + `actionHxTarget` (an in-place button) | Empty, and an in-place action (Clear filter, Add rule) |
| **N-warn** | **new:** `oconeco/empty :: notice('warn', …)`, `role="status"`, triangle glyph, hidden word "Warning:" | Blocked but not broken: over a limit, partly unavailable |
| **N-error** | **new:** `oconeco/empty :: notice('error', …)`, `role="alert"`, cross glyph, hidden word "Error:", `Retry` as the usual action | A section failed to load or a write failed |
| **T** | `oconeco/table` / `mini-table` own `emptyMessage` row | A list whose own body is empty (also `emptyMessageHtml` for "clear filters" markup) |
| **P** | The app's full error page (not a lib fragment): 403 / 404 with the normal chrome | The viewer cannot see the page at all |

**Gap found, the reason for the new variant:** `empty` has no role and no tone. An error drawn with it is announced to nobody and looks like an ordinary empty line. Today the table's error (`table.error`) is a bare `text-bad` paragraph with no role, no glyph and no Retry, and `mini-table` has no error state at all (both listed under follow-ups, not changed here). So a missing variant is **N-warn / N-error**; the three `empty` variants cover every plain empty state.

## 3. The states, per screen

"Action" is the single thing offered. "Fragment" is from section 2. Wording is the proposal; the screen proposals' own wording wins where they differ until Sean answers section 8.

### 3.1 Home (details in #131 section 2.5)

| ID | When | Message | Action | Fragment |
|---|---|---|---|---|
| H1 | Feed has no topics yet | "No topics yet in the forums you can read." | **New topic** (with its key hint, if the viewer may post) | EA |
| H2 | Search or filter matches nothing | "No topics match 'gdp' in FAND-ETL." (names the query and the forum filter) | Clear filter | EH |
| H3 | Forums panel, workspace with only General | no message: the General row is the content | none | none |
| H4 | Viewer reads the root but **no** sub-forum | **Standard page. No message at all.** | none | none (rule 3) |
| H5 | Viewer reads only some sub-forums | no message; the count is "Forums (3)" | none | none (rule 3) |
| H6 | `feed_forum` names a deleted or unreadable forum | "That forum is no longer available." and the whole feed shows | none | E |
| H7 | Scope API or feed query failed | "Could not load the topics." | Retry (re-gets the feed region) | N-error |
| H8 | Forums panel list failed | "Could not load the forums." | Retry | N-error |
| H9 | Anonymous visitor, workspace has no public sub-forum | Standard page (same as H4) | none | none |
| H10 | Chooser lists a forum the viewer lost access to between load and submit | "That forum is no longer available." and the search runs on the whole workspace | none | E |
| H11 | Viewer cannot read the page at all | "This page is not available to you." Signed out: "Sign in to see this page." | Sign in (signed out only) | P |

Not an empty state, but the neighbour: a viewer with nothing attached anywhere sees H1 and the usual search box; it is never replaced by a "Get started" panel (policy P2, no hero blocks).

### 3.2 Settings (details in #132 sections 3 and 6)

| ID | When | Message | Action | Fragment |
|---|---|---|---|---|
| S1 | Goggles: no rules at this level or above | "No goggle rules yet." | Add rule | EH |
| S2 | Tools: no tool set here or above | no message (the catalog still lists every tool with its default); this is not empty | none | none |
| S3 | Corpora: none attached here or above | "No corpora attached." | Attach corpus (editors only) | EA |
| S4 | Corpora: all attached ones are unreadable to the viewer | "No corpora you can read." (the mini-table's persistent note says some are not shown, as today, issue #1201) | none | T |
| S5 | This forum's own members: none | "No members of its own." (workspace members still listed above) | Add member (editors only) | EH |
| S6 | Purpose / template: nothing set anywhere | the value shows the app default's own name, e.g. "Wide web (default)"; never a blank | Override | none (a value, not an empty) |
| S7 | **Too many goggle rules to combine** | see section 4 | Review rules | N-warn |
| S8 | Adding a rule would push the combined goggle over the cap | "Rule not added: this would make 201 rules, and 200 is the limit." (inline, in the add row) | none: the form stays open | N-error |
| S9 | A save failed (network or server) | "Could not save. Nothing changed." in that row | Retry | N-error |
| S10 | Stale: someone changed an ancestor while the page was open | "This value changed while you were looking. Showing the new one." (the row re-renders) | none | N-warn |
| S11 | Viewer may not edit | the page shows values and source labels; Override, Revert, Add are simply absent. No "you cannot edit" line | none | none |
| S12 | The settings read failed | "Could not load the settings." in the failed panel; other panels render | Retry | N-error |
| S13 | A tool's setting is unavailable at this level (a standing processor) | "Runs on a corpus. Switch it on at the corpus." | Open corpus | EA |
| S14 | A topic's settings page (Purpose and Tools only) | Goggles, Corpora and Members panels are absent, not empty | none | none |

### 3.3 Tools menu (**provisional**; #128 not written yet, from design doc Q6)

| ID | When | Message | Action | Fragment |
|---|---|---|---|---|
| T1 | A topic lists only on-demand tools; none is on | "No tools are on for this topic." | Open settings | EA |
| T2 | Standing processors group at a forum or workspace | read-only rows, each "Runs on <corpus>. Switch it on at the corpus." (same as S13) | Open corpus | EA |
| T3 | Actions on stored data group, viewer cannot run any | the group is absent, not empty (the re-analyze screen owns the "can't analyse" wording) | none | none |
| T4 | Tool catalog or effective-tools resolver failed (API #2009) | "Could not load the tools." | Retry | N-error |
| T5 | Every tool off at every level | "All tools are off here." with the source: "off in workspace" (source label) | Open settings | EA |

### 3.4 Re-analyze (details in #133 section 7)

| ID | When | Message | Action | Fragment |
|---|---|---|---|---|
| R1 | Checked, every ticked action touches 0 documents | "Nothing to do: 0 documents would change." | Back | EH |
| R2 | No LLM set for this forum | "No LLM is set for this forum." (row disabled, not an error) | Open settings | EA |
| R3 | An action is already running on a ticked corpus | "Already running on Zoning minutes." | Show job | EA |
| R4 | The viewer can analyse some of the corpora but not others | "You can't analyse this corpus." on each greyed row | none | E |
| R5 | No jobs on the Running tab | "No jobs are running." | none | E |
| R6 | Dry-run failed | "Could not check: <short reason>." (ticks kept) | Retry | N-error |
| R7 | Launch refused: counts grew since Check (over the 10% rule) | "Counts changed since you checked." with the new table | none (Run needs a second press) | N-warn |
| R8 | A job failed | the `job-progress` fragment's own error summary (unchanged) | Re-run | (job-progress) |
| R9 | The jobs list failed to load | "Could not load the running jobs." | Retry | N-error |
| R10 | No corpora in the forum | The Analyze button is absent; if opened by URL: "This forum has no corpora to analyse." | Attach corpus (editors only) | EA |

### 3.5 Across all four

| ID | When | Message | Action | Fragment |
|---|---|---|---|---|
| X1 | HTMX request fails (offline, 5xx) in a swapped region | "Could not load this part of the page." in that region, nothing else disturbed | Retry | N-error |
| X2 | Session expired during an HTMX request | "Your session ended. Sign in again to continue." | Sign in | N-warn |
| X3 | Forum does not exist, or the viewer cannot read it | one page, one message: "This page is not available to you." (404 and 403 are the same words, so a reader cannot probe for existence) | Go to Forums | P |
| X4 | Loading | a loading indicator on the affected region only; never an empty line while loading | none | none |

## 4. "Too many goggle rules to combine" (design doc Q3, C1)

What is happening (design doc Q3): goggle rules from every level combine down the tree, nearest wins per site. The combined goggle can exceed the engine's cap on rules. `ReadingListGoggleCompiler` **refuses over-cap input rather than truncating** (`GoggleCompileStatus`). The design doc says the UI "must say 'too many rules to combine' instead of quietly dropping parent rules".

The proposal:

```
┌▾ Goggles  (212 rules, 120 from above) ───────────────────────────────────────────────┐
│ ⚠ Warning: Too many rules to combine: 212, and the limit is 200. Search is not using │
│   this goggle until 12 are removed.                         [ Review rules ]          │
│ Boost  forbes.com        ×2   [from workspace]                                        │
│ Bury   forbes.com/sites  ×2   [set here]                                              │
│ … (rows as in the settings proposal)                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

- **Where it shows:** the Goggles panel on the settings page, **above the rows** (so it is read before the list), as N-warn. A warning, not an error: the page works, search works, only the goggle is not applied.
- **Message:** "Too many rules to combine: 212, and the limit is 200. Search is not using this goggle until 12 are removed." The numbers (rule count, limit, how many over) come from `GoggleCompileStatus`; the template never holds the 200. "Search is not using this goggle" is the **assumed** effect of "refuses over-cap input" and needs the backend to confirm (open question C, and follow-up 1). If the backend instead falls back to something (the previous goggle, only this forum's rules), the sentence changes and nothing else does.
- **Parent rules are named, not hidden:** the panel title carries "(212 rules, 120 from above)" so the reader sees where the bulk comes from. Rows keep their source labels, so "from workspace" rows are visible and each can be removed where it is set.
- **One action, "Review rules":** scrolls to and focuses the first rule from the largest source (a link to `#goggles`, or, for a rule owned above, to the page that owns it, as settings 4.2 does for corpora). For an editor on a forum whose over-the-cap rules sit mostly above, the action reads "Review rules at FAND" when the viewer may edit there, and drops to plain text when not.
- **A viewer who cannot edit:** the line shows with no action, and adds "Ask the owner to remove some." (the owner's name is not shown here; the header panel already has it).
- **A rule that would push it over (S8):** refused at save, inline in the add row, with the same numbers. The form stays open with what was typed. This is N-error because the write failed, not N-warn.
- **Other screens:** the cap condition is also true on the home page's search strip, where it changes ranking. Recommendation: **do not** add a warning there (a reader cannot fix it, and rule 3 forbids explaining why). Only people who can edit goggles see a one-line N-warn above the search strip, with the same link. Question B asks.
- **Mobile:** the line wraps; Review rules is a ≥44 px button on coarse pointers.
- **Keyboard:** no new key. The panel's chevron and the action are Tab stops in reading order; focus goes to the first listed rule after Review rules.
- **The word for it:** "goggle" is Brave's term and appears nowhere else on a page that has no goggle rules. Where a viewer has never seen the word, the panel title explains once: "Goggles (rules that boost or bury sites in search)".

## 5. The one new piece: `oconeco/empty :: notice`

Built and tested in this PR (`EmptyNoticeFragmentTest`, five cases: error, warn, no action, escaping, plain `empty` unchanged).

```
 ⚠ Warning: Too many rules to combine: 212, and the limit is 200. …      Review rules
 ✕ Error: Could not load the topics.                                       Retry
```

- Signature: `notice(tone, message, actionLabel, actionHref, actionHxGet, actionHxTarget)`. The action arguments are the same as `empty`'s, so a caller moving from `empty` to `notice` changes the name and the first argument.
- `tone = 'error'` renders `role="alert"` and `text-bad`; any other tone (use `'warn'`) renders `role="status"` and `text-warn`. Both carry an `aria-hidden` glyph and a screen-reader-only word ("Error:" or "Warning:"). A screen reader hears the word, then the message.
- The message is escaped (`th:text`), so a forum label or query that contains markup cannot inject it.
- No `keyHint`: an error line owns no key.
- A Retry is `actionLabel='Retry'`, `actionHxGet=<the region's own URL>`, `actionHxTarget=<the region's id>`, `hx-swap="outerHTML"` (as `empty`). The swap replaces the whole target region, and the Retry button has no `id`, so htmx cannot restore focus to it: after a Retry (failed or not) focus falls back to the page. The fragment does not manage focus; see section 6.
- Same gating rule as `empty`: when a call carries a `th:if` on its own element, use `th:insert`, not `th:replace`.

Colours stay on tokens (`text-bad`, `text-warn`); contrast is the themes' existing status pair (policy section 3 and the colour test). Nothing is added to `themes.css`.

Considered and rejected: a banner variant (a full-width tinted bar). The siblings' error rules are all per-panel, and policy P2 spends no height on bars that say what a line can.

## 6. Keyboard and mobile for every state

- **No state registers a key.** The one `keyHint` in the table is H1's New topic, which reuses a key the forum page already binds (the home proposal's 2.6). Retry and Review rules are reached by Tab.
- **Focus after an HTMX swap that renders an error:** the fragment does not manage focus, and a swap that replaces the region drops focus on the replaced button (it has no `id`). `role="alert"` makes a screen reader read a new error without moving focus. Recommendation for the build: the caller gives the region a heading with an `id` and the swap handler focuses it (`hx-on::after-swap`), one line per call site; it is not built here because focus rules belong with the siblings' region markup (question E).
- **Mobile (390x844):** every line wraps; actions have the 44 px coarse-pointer hit area; no state is hover-only (source labels and warning words are visible text); the dialog-based states (R-group) stay inside `100dvh`.

## 7. Findings

- **The table's error is not accessible.** `oconeco/table` renders `table.error` as a plain `text-bad` paragraph (no role, no glyph, no Retry), and `oconeco/mini-table` has no error state, only `emptyMessage`. The sibling proposals all say "inline error row with Retry"; today only a fragment-level `notice` can do that. Not changed here (it touches two shared fragments and every caller).
- **`emptyMessage` already says "why" for tables** (`emptyMessageHtml` can carry a "clear filters" link), so the table-level empty states (H2, T) need no new code.
- **Nothing in this repo knows the goggle cap.** The number must come with the compile status; see follow-up 1.
- **An unreadable ancestor is the only place a name is hidden today** (settings, "a parent forum"). Rule 3 extends the same idea to counts, which the home proposal already does (its A2).

## 8. Open questions for Sean

Letters are this page's own. Each has a recommendation and what happens if you stay silent.

**A. Pick one: what does a viewer see when they can read a root forum but none of its sub-forums?** (Home proposal's own question A2 asks the same; this is the wording side.)

- **A1.** The standard page, no message (home H4). Cost: the reader is never told sub-forums exist.
- **A2.** The workspace page with "No forums you can read." Cost: it tells the reader hidden forums exist, and uses "workspace" for someone who cannot use one.

Recommendation: **A1** (rule 3). Default if silent: A1.

**B. Pick one: who sees the "too many goggle rules" warning?**

- **B1.** Only the settings page's Goggles panel (everyone who opens it).
- **B2.** B1, plus a one-line warning above the home page's search strip for people who can edit goggles.
- **B3.** B1, plus a warning on the home page for everyone.

Recommendation: **B2**: the people who can fix it find out where they work, and readers are not shown a problem they cannot act on. Default if silent: B2.

**C. Pick one: do the warn and error lines say what the backend does when the goggle is over the cap?** "Search is not using this goggle until 12 are removed" is my reading of "refuses over-cap input". If the compiler falls back to something else, the sentence is wrong.

- **C1.** Keep the sentence as written; confirm with corpusminder before build (follow-up 1).
- **C2.** Say only "Too many rules to combine: 212, and the limit is 200. Remove 12." (no claim about the effect).

Recommendation: **C1**, with C2 as the fallback wording if the backend cannot say. Default if silent: C2, because it claims nothing that may be wrong.

**D. Pick one: should 403 and 404 use the same words?** X3 says "This page is not available to you." for both, so a reader cannot test whether a forum exists. Alternative: "Not found" for 404 and "You don't have access" for 403, which is clearer to a legitimate user and leaks existence.

Recommendation: **same words**. Default if silent: same words.

**E. Pick one: who restores focus after a Retry swap?**

- **E1.** The caller, one `hx-on::after-swap` line per region, focusing the region heading (recommended).
- **E2.** The `notice` fragment, by giving its Retry button an `id` derived from the region id (an extra argument; auto-focus after swap).

Recommendation: **E1**. Default if silent: E1.

**F. Pick any, or none: which of these extras do you want in the first build?**

- **F1.** Move the table's `table.error` and a new `mini-table` error onto `notice` (a lib change touching two fragments; see follow-up 2).
- **F2.** A "Review rules" action that scrolls and focuses the first offending rule (section 4); without it the action is a plain link to the panel.
- **F3.** The "Goggles (rules that boost or bury sites in search)" explanation on the panel title (section 4).

Recommendation: F2 and F3 in the settings build; F1 as its own change. Default if silent: F2 and F3.

## 9. Done-when check

| Required | Where |
|---|---|
| Table of states, wording and the fragment used | Section 3 (5 tables, 44 states, each with its fragment) |
| The size-cap case, from design doc Q3 | Section 4 |
| `empty.html` change tested | `oconeco/empty :: notice`, `EmptyNoticeFragmentTest` (5 cases) |
| No-umbrella-word rule | Section 1, rules 1 to 3 |
| Keyboard and mobile | Section 6 |
| Open questions as a lettered list | Section 8 |

## 10. Follow-up suggestions

1. **The goggle cap is not available to the UI.** The warning needs rule count, limit and per-source counts. **Do:** expose `GoggleCompileStatus` plus per-source counts for a forum's combined goggle in corpusminder-spring, and confirm what search does when the compile is refused (question C). *(Where: `ReadingListGoggleCompiler`, forum settings read endpoint; the settings proposal's follow-up 4 asks for the same data.)*
2. **Tables show errors without a role or Retry, and mini-tables show none.** **Do:** render `table.error` and a new `MiniTableModel.error` through `oconeco/empty :: notice('error', …)`, with a test. *(Where: `table.html` line 132, `mini-table.html`, `MiniTableModel.kt`.)*
3. **Mocked backend data.** The "no longer available" lines (H6, H10) need the server to say a forum id was dropped. **Do:** have the feed endpoint return `ignoredForumId` when a `feed_forum` parameter is unreadable or deleted. *(Where: the feed endpoint of the home proposal's follow-up 3.)*
4. **Tools menu states are provisional.** **Decide:** once #128 is written, re-check section 3.3 against its states table (owner: whoever merges #128).
5. **Screenshots.** **Do:** create the ux-bot credentials file (tests/screens/README.md) so the home, settings and re-analyze proposals can attach a "today" baseline.

— drafted by claude
