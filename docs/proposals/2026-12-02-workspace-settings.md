# Workspace settings page, with "where does this value come from" labels — 2026-12-02

**Status: proposal, not decided. Open questions for Sean are in §8.** Issue oconeco-ui#127 (item 3 of
#33; parent epic seanoc5/corpusminder-spring#2003).

Builds on the approved design doc
[`docs/design/workspaces-and-tools.md`](https://github.com/seanoc5/corpusminder-spring/blob/master/docs/design/workspaces-and-tools.md)
(corpusminder-spring; defaults approved 2026-11-08): Q3 (override vs aggregate, per setting), Q4/D2
(members), Q7/G1 (when the layering is hidden), Q2/B2 (corpora shared down), Q6/F1 (tools). Policy
§5 "Detail pages", §3 "State pill", §4 keys, P6 undo, and the mobile baseline apply.

**Screenshots:** none in this PR. The "today" baseline needs `tests/screens/ux-shots.js` logged in as
ux-bot, and this worker has neither the credentials file nor `node_modules`. What is described as
"today" below comes from the corpusminder code (`UserSearchPreferenceService.describeInheritedForumDefaults`,
`forum-form.html`) and the merged tools API, not from a capture.

## 1. What this screen is for

One page where an owner sees, for one forum, every setting that **flows down the tree**, and for each:
what the value is, **where it comes from**, and the one action that makes sense (override it here, or
give it back to the parent). Six groups, one panel each:

| Group | Inheritance rule (design doc Q3) | What the row can say |
|---|---|---|
| Purpose, search template | override: nearest set value wins | one value, one source |
| Goggles | aggregate: rules from every level combine, nearest wins per site (C1) | a list of rules, each with its own source |
| Tools | aggregate by key: on/off/unset per tool, nearest explicit wins | one switch per tool, each with its source |
| Corpora | aggregate (B2: attached at a parent = shared down) | a list, each attachment with its source |
| Members | override unless the design doc's D2 switch is on | two lists plus the switch |

**Not on this page:** visibility (never inherited, stays on the forum's main edit form), default
processing level (copied at create, not live), the tools *menu* grouped by kind and the (re)analyze
menu (screens 4 and 5 of the brief, separate proposals; this page only needs the on/off row).

## 2. The two modes (design doc Q7/G1)

| | **Standard** forum (no sub-forums, and not inside a workspace) | **Complex**: a workspace root, or any forum below one |
|---|---|---|
| Heading | "Settings" | "Settings" (the root's page also says "Applies to every forum inside", see §4) |
| Source labels | **none**; the page passes `source = null` and the fragment renders nothing | on every row of the five groups |
| Override / revert | none: there is nothing to inherit from | per row, §3 |
| Members | one table | workspace table + this forum's table + the design doc's D2 switch (§5) |
| The word "workspace" | never appears | appears only inside source labels ("from workspace") and the root's own heading note |

The standard page is the complex page with the label column and the Revert buttons removed, not a
second layout. That keeps "promotion" (the first sub-forum appears) a data change: the same page
grows labels, with no redirect and no new route. The route is the app's call; this proposal assumes
the settings live under the forum's own address (`/forums/{id}/settings`, or today's edit page
extended), and **never** under a `/workspaces` path (Q7).

Which mode a page is in comes from the merged forum scope read model (corpusminder #2007,
`isWorkspace` / ancestors) and the derived `kind` field (#2008). Standard = no ancestors and no
descendants.

## 3. The source label (the shared piece)

One new lib fragment, built in this PR: **`oconeco/source-label :: sourceLabel(source, from, off)`**
(doc: `oconeco-ui-lib.md` "Source label", test: `SourceLabelFragmentTest`, CSS: `source-label.css`).

```
 set here        (solid outline, check glyph)       this forum owns the value
 off here        (solid, cross glyph, struck word)  this forum switched it off
 from workspace  (dashed outline, up-arrow glyph)   the value comes from the root
 from FAND-ETL   (dashed)                           ... or from a nearer ancestor, by its label
 off in workspace(dashed, struck word)              switched off by an ancestor
 from a parent forum                                ancestor exists but the viewer cannot read it
 (nothing)                                          standard forum, or a tool nobody has set
```

Rules:

- **Nearest source, not always the root.** At level 3 the label names the forum that actually set the
  value. "workspace" is used only when that forum is the level-0 root; otherwise its label.
- **Words, never colour alone.** Every state has a glyph and a word; neutral colours only (an off
  tool is not an error). Dashed = borrowed, solid = owned: the same shape language as the display
  taxonomy chips, kept in its own class so the two never restyle each other.
- **Unreadable ancestor is not named** ("from a parent forum"), matching
  `describeInheritedForumDefaults`, the merged tools API (`source.label = null`) and the policy
  rule that a settings view must not leak a private forum's name.
- **It maps onto the merged tools API with no glue.** `source.scopeId == this forum` → `'own'`;
  `source` with another scope → `'inherited'` and `from = label`; `source == null` (catalog
  default) → nothing. `state == OFF` → `off=true`.

**Why a fragment and not a CSS class:** the words, the escaping of an ancestor's label, the
unreadable-ancestor fallback and the "render nothing for a standard forum" rule are all behaviour
that three apps would otherwise re-implement. The test pins each.

## 4. Layout

Detail-page shape from policy §5: header panel, then panels in one column (a settings page has no
wide-column/rail split worth having, and a rail would make the source chips wrap). Every group is an
`oconeco/panel :: panelx` (collapse, remembered per user). Panels do not need height resize: each
is a fixed list of rows (opt-out, comment it in the template). The Members and Corpora tables are
`oconeco/mini-table`, which already resizes.

```
┌ Forum · FAND-ETL ──────────────────────────────────────────── [Edit] [☰] ┐
│ Settings   Part of the FAND workspace. Values below come from here or from │
│            the forums above; an override only affects this forum and the   │
│            forums below it.                                                │
└────────────────────────────────────────────────────────────────────────────┘
┌▾ Purpose and search ─────────────────────────────────────────────────────┐
│ Purpose          Policy review            [from workspace]   [Override]    │
│ Search template  Brave + Solr (default)   [set here]         [Revert]      │
│                  Reverting returns to "Wide web" from workspace.           │
└────────────────────────────────────────────────────────────────────────────┘
┌▾ Goggles  (3 rules, 2 from above) ───────────────────────────────────────┐
│ Boost  forbes.com        ×2   [from workspace]                             │
│ Bury   forbes.com/sites  ×2   [set here]   overrides: boost ×2 from workspace│
│ Bury   example.net       ×1   [from FAND]                         [Revert…]│
│ ┌ + Add rule ───────────────────────────────────────────────────────────┐  │
└────────────────────────────────────────────────────────────────────────────┘
┌▾ Tools ─────────────────────────────────────────────────────────────────┐
│ On demand                                                                  │
│  Fact-check          (● On )   [from workspace]                            │
│  Compare viewpoints  (○ Off)   [off here]                      [Revert]    │
│ Standing (runs on a corpus)                                                │
│  Boilerplate removal  On   [from corpus: switch it at the corpus] ↗       │
└────────────────────────────────────────────────────────────────────────────┘
┌▾ Corpora  (4: 2 here, 2 from above) ─────────────────────────────────────┐
│ ▤ Country briefs   [set here]    ▤ Glossary   [from workspace]            │
│   (mini-table: icon, label, docs, source chip, Detach / "detach at …")    │
└────────────────────────────────────────────────────────────────────────────┘
┌▾ Members ───────────────────────────────────────────────────────────────┐
│ (see §5)                                                                   │
└────────────────────────────────────────────────────────────────────────────┘
```

### 4.1 One row, three columns

A settings row is the policy's label/value grid: label in a narrow `bg-band` left column (about 20%),
value on `bg-surface`, and a trailing cell holding the source label first and the action second, so
the eye reads *what → where from → what can I do*. Rows are one line; the extra sentence (the revert
consequence, the "overrides boost ×2") is a second muted line under the value, only when it exists.

### 4.2 Actions (policy P5/P6)

- **Override** opens the value's own editor in place (the same `ui/field` edit the forum page uses),
  pre-filled with the inherited value. Saving flips the chip to **set here**.
- **Revert** (quiet button, shown only on a **set here** or **off here** row that has something to
  fall back to) deletes this forum's value. Reversible, so it runs at once with an **Undo toast**,
  never a confirm. The row's second line says what it will return to ("Reverting returns to Wide web
  from workspace") *before* the click, so the click is not a guess.
- **Tools:** the on/off control is the policy's **state pill** (one `<button aria-pressed>`), not a
  new tri-state widget. Clicking an inherited pill sets an explicit value here that is the opposite
  of the inherited one (chip becomes **set here** / **off here**); Revert removes it. "Unset" is
  therefore never a third click state. Standing processors are read-only here with a link to the
  corpus (design doc: they are only settable at a corpus).
- **Goggles:** each rule is its own row with its own chip. When a rule here buries what an ancestor
  boosts (C1), the second line says so ("overrides: boost ×2 from workspace"), per the design doc's
  "show where each rule came from".
- **Corpora:** an attachment from above has no Detach here; its action reads "Detach at workspace" and
  links to the page that owns it (visible only to someone who can edit there, else plain text).
  Whether a forum may opt out of a shared corpus is open question B in §8.

### 4.3 The workspace root's own page

The root has no ancestors, so a row there is either **set here** or unset (no chip). That view answers
a different question, "who do I affect?", so the header note and each row gain a trailing count:
"Applies to every forum inside. 3 of 5 forums override this." The count links to the forums that do.
This needs one number per setting from the API (§9, follow-up 2).

## 5. Members (design doc Q4, D2)

```
┌▾ Members ───────────────────────────────────────────────────────────────┐
│ Workspace members (FAND)                              [Manage there ↗]   │
│   Priya N.   Admin    Sam T.   Member    Lee K.   Member    (3)          │
│ ☐ Members of FAND can read and post in every forum inside it             │
│   This forum:  ☑ Follow that      [set here / from workspace]            │
│ This forum's own members                                          (2)    │
│   (mini-table: name, role, added, source: "this forum" | "via FAND")     │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Two lists, not one merged list.** The workspace list is read-only here (a link takes you to the
  root's page); the forum's own list is editable. A merged list would hide that removing someone from
  the forum does not remove their workspace access.
- **The D2 switch is two settings with the same label shape:** the root's "Members of FAND can read
  and post in every forum inside it" (root page only, off by default) and, on each forum, "Follow
  that" with a source label (opt-out per forum, per D2).
- **Turning the root switch on widens access, so it is the one action here that confirms.** A native
  `<dialog>` (policy: never `hx-confirm`) states the effect in numbers: "Everyone listed above, 3
  people, will be able to read and post in 5 forums, including 2 private forums." Buttons: **Turn
  on** / **Cancel**; default focus on Cancel. Turning it off is reversible and runs with Undo. The
  server computes the numbers (§9, follow-up 3).
- Rows via the workspace say **via workspace** in the source column, using the same fragment
  (`inherited`, `from = "workspace"`).

## 6. States

| State | What the page shows |
|---|---|
| Standard forum | The five panels, no chips, no Override/Revert, one Members table |
| Complex, all inherited | Chips say **from …**; Override on each row; no Revert anywhere; header counts "0 set here" |
| Complex, some overridden | Mixed chips; Revert only on **set here / off here** rows |
| Tool off by an ancestor | **off in workspace**; the pill shows Off and an override turns it **on here** (chip **set here**) |
| Ancestor not readable | **from a parent forum**; row editable here, nothing named |
| Viewer cannot edit | Chips and values only; no Override, Revert, Add or switch (the API's `settableHere=false`) |
| Empty group | One muted `oconeco/empty` line with its Add action ("No goggle rules yet. Add a rule") |
| Too many goggle rules to combine | The Goggles panel keeps its rows, adds a warning line with `role="status"` and a link to the longest sources: "Too many rules to combine (212 of 200 allowed). Parent rules are not being dropped quietly: the combined goggle is not sent until you remove 12." Screen 7 of the brief owns the final wording |
| Saving | The row's chip dims and the control is disabled until the response; `htmx:responseError` shows an inline error **in that row** with Retry (policy: never a blank swap) |
| Stale (someone changed an ancestor while the page was open) | Next save returns the fresh row; the Undo toast is not offered for a row that changed under you |
| Deep nesting (level 3 or 4) | Chips name the nearest source, not "workspace" |
| Topic settings (design doc I1) | Same page type with only Purpose and Tools panels; no Goggles, Corpora or Members |

## 7. Keyboard and mobile

**Keyboard (policy §4):** no new global shortcut. The page registers no letter keys; everything is a
real `<button>` or link reachable by Tab in reading order (value, chip is not focusable, action).
Panels collapse with the existing panel chevron. The Override editor opens focused, **Enter**
saves, **Esc** cancels via `keymap.js` `pushLayer` (no raw keydown listener). The Undo toast keeps
its existing shortcut. If Sean wants a jump key per panel (`g` then a letter), it goes through the
registry and is a later step.

**Mobile (`mobile-baseline.md`, 390×844):**

- Rows stack below `md`: label above value, chip and action on a third line, wrapping. The chip is
  text, so nothing depends on hover.
- Revert, Override, the pill and the D2 checkbox get the ≥44×44 px coarse-pointer hit area.
- Tables (members, corpora) sit in the standard horizontal scroller with a sticky first column.
- The D2 confirm `<dialog>` fits `100dvh` and scrolls inside.
- Inputs 16 px; the goggle rule editor collapses to one column.

## 8. Open questions for Sean

The letters A to E below are this page's own. The design doc has its own option labels (its Q2 option B2, Q3 option C1, Q4 option D2); they are always written "design doc" or with their Q number here, never as a bare letter.

**A. Pick one: where does the settings page live?**

- **A1.** A new `/forums/{id}/settings` page; the existing edit form keeps name, visibility and the
  scalar fields. Cost: two places to edit a forum.
- **A2.** Fold these panels into today's forum edit page. Cost: a long page; the complex-only parts
  hide on a standard forum.
- **A3.** A "Settings" tab on the forum page itself. Cost: depends on the forum-page redesign already in
  progress (the advanced/beginner view).

Recommendation: **A1**, because the edit form is for the forum's identity and this page is for what
it inherits; the page is the same for standard and complex forums, so it avoids a layout fork. Default if silent:
A1.

**B. Pick one: can a forum opt out of a corpus shared from above?** (design doc Q2, option B2, says only that a parent's corpora are shared down.)

- **B1.** No. A shared corpus can only be changed where it is attached. Simplest; matches the doc.
- **B2.** Yes, an "off here" per corpus, like tools. Mirrors tools, but it is a new access-adjacent rule
  that changes what the agent retrieves.

Recommendation: **B1**. The page then shows "Detach at workspace" and never "off here" on a corpus.
Default if silent: B1.

**C. Pick one: what does a tool nobody has set show?** (the API returns `source = null`, the catalog
default.)

- **C1.** Nothing: no chip. Quiet.
- **C2.** A plain "default" chip. Costs one more word per row, but the reader never wonders whether
  "no chip" means "unknown".

Recommendation: **C2** for tools only (they are the long list where a blank cell is ambiguous);
Purpose and template show the app default's own name instead. This needs a third source value in the
fragment (`'default'`); it is a small addition if you say yes. Default if silent: C1, no new state.

**D. Pick any, or none: which of these extras do you want in the first build?**

- **D1.** The "overrides: boost ×2 from workspace" second line on goggle rows.
- **D2.** The "3 of 5 forums override this" counts on the root's page.
- **D3.** A "Show only what's set here" filter above the panels.

Recommendation: D1 and D2 (they answer "why" and "who do I affect"); skip D3 until a page is long
enough to need it. Default if silent: D1 and D2.

**E. Pick one: may complex pages use the word "workspace"?** The page for the
root says "Applies to every forum inside" and source labels say "from workspace". The brief says the
word never appears on a standard forum, which holds, but it does appear on complex ones (Q5/E4 says
"workspace" is a real UI word, only the umbrella word is banned).

- **E1.** Yes, use "workspace" where the root is named.
- **E2.** Use the root forum's own label instead ("from FAND"), never "workspace".

Recommendation: **E1**, as the brief writes it ("from workspace / set here / off here"). Default if
silent: E1.

## 9. Follow-up suggestions (backend data that does not exist yet)

Not done here: this PR changes only the proposal, one shared fragment and its docs. Corpusminder-spring
is untouched.

1. **Unified per-setting source for Purpose, template, goggles, corpora and members.** Today only
   Purpose/template (`describeInheritedForumDefaults`) and tools (merged API #2009) report a source.
   The page needs one shape `{value, source: {scopeId, label|null} | null, settableHere}` for the
   other three. **Do:** add a forum settings read endpoint in corpusminder-spring returning it per group.
2. **Counts for the root's page**: how many forums below override each setting, with their ids.
   **Do:** add `overriddenBy` to the settings response for a level-0 forum.
3. **D2 switch impact numbers**: people, forums, and private forums affected if the root switch is
   turned on. **Do:** add a dry-run read next to the (not yet built) membership write path (carve 4).
4. **Goggle combine status**: rule count, cap, and which source contributes how many.
   **Do:** expose `GoggleCompileStatus` plus per-source counts for a forum's combined goggle.
5. **Write path for settings** (set/unset a value at a forum; carve 7 of the design doc). The page's
   Override/Revert needs it; until then the proposal is read-only.

— drafted by claude
