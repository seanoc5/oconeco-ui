# Guidance review, 2026-12-10 (oconeco-ui#198)

Review of `skill/SKILL.md` and `docs/oconeco-ui-policy.md` (with its decision log) for contradictions, stale text and gaps. Companion files: [`rules-index.md`](../rules-index.md) (every rule, one line each, stable ids) and [`operator-corrections.md`](../operator-corrections.md) (dated history of operator asks).

Read-only on the apps. The SAMlytics claim in G1 comes from the issue text; the SAMlytics repo was not reachable from the review sandbox, so it is **not re-verified**.

## Counts

| Item | Count |
|---|---|
| Rules indexed | 218 (16 areas; the browsers area has no rule yet) |
| Contradictions found | 11 (C1–C11; C1, C7, C9, C11 fixed as Do items, 7 need a decision) |
| Gaps found | 7 (G1–G7; G1 and G2 need a decision) |
| Do fixes applied in this PR | 14 (D1–D14 below) |
| Do fixes found, not applied | 1 (D15, duplicate wording; reflowing it risks changing meaning) |
| Decide items | 10 (C2, C3, C4, C5, C6, C8, G1, G2, X1, X2); **all 10 resolved 2026-12-09, recommendations accepted (oconeco-ui#213)** |
| In-flight items, noted only | 15 (F1–F15) |

## Do: mechanical fixes (applied in this PR)

| Id | Fix | File |
|---|---|---|
| D1 (C1) | Tables rule 1 said the leading glyph is the row's link and the field text "is not a link"; the 2026-11-28 decision (#107) made the label the link and the glyph the expander. Reworded. | SK |
| D2 | Detail-pages text pointed to "section 4, `ui/panel`"; panels are in section 3. | POL |
| D3 | Three in-page anchors (`#tables`, `#editing`) matched no heading; now the real slugs. | POL |
| D4 | Status line still said "next: skill v1 and phase 1 issues"; both are done. | POL |
| D5 | Q8 said "last 50"; the 2026-10-15 log row made retention the larger of 50 groups or 24h. Added the pointer. | POL |
| D6 (C7) | Ctrl+K row said "Command mode" only; in a Heuresis app it reopens the last-used tab. Added in both files. | SK, POL |
| D7 (C9) | Skill's Heuresis bullet listed the step-1 tabs only; now the shipped seven, the `=` prefix and the Search-in row. | SK |
| D8 | Sync gaps: skill lacked the visibility glyph and word-cloud tiers; policy lacked click feedback (rule and log row). Each added, wording taken from the other file or the lib doc. | SK, POL |
| D9 (C11) | "Selenium test per component"; the repo uses Playwright. | POL |
| D10 | Skill said theme CSS is "moving to the lib in #7"; `themes.css` has shipped there. | SK |
| D11 | "Hand-written tables must still meet rules 1–10"; there are 12. | SK |
| D12 | Two log rows state rules since reversed (2026-10-21 "row click selects, ↗ opens"; 2026-11-19 "glyph is the only link"). Annotated as superseded; rows not reordered or deleted. | POL |
| D13 | Keyboard table implies completeness but omits `o`, `x`, `v`, `z`, Shift+J/K, Alt+Down, Alt+←/→, Ctrl+Shift+F. Added a note naming them and the `?` overlay as the full list. | POL |
| D14 | P1 "minimum 1280px" read against the mobile baseline looks contradictory; clarified that below 1280 only the baseline applies. | POL |
| D15 (not applied) | The omnibar is described twice (section 7 and SK), the sub-table row click three times, "no `hx-confirm`" three times, the state pill three times. Consolidating means choosing which copy wins; leave to an editing pass. | POL, SK |

Premise checks that came out clean (no fix): `showTopCount` / `topCount` naming matches the code; the log's out-of-order dates (2026-11-08 and 11-09 rows after 12-01) are history and were left alone.

## Decide: contradictions and gaps needing the operator

Each shows two choices, a recommendation, and what changes in the apps. Default if silent: the recommendation is applied only when the operator says so; nothing changes in the meantime.

> **Resolved 2026-12-09 (oconeco-ui#213):** the operator accepted all 10 recommendations (Needs-you A13). Each item below is marked ✅ RESOLVED with what was applied; the rule docs and rules index are updated, and the visibility glyph code change (C3) shipped in the same PR.

**C2. Can viewers drag columns to reorder and resize?** ✅ RESOLVED 2026-12-09: A. Drag text removed from policy §5 and UI-TBL-22 (retired); Q5–Q7 closed. The 2026-11-09 log row says "no drag-and-drop, no width resize" (move buttons only); the section 5 text still describes drag reorder and edge resize (Q5, open). Q6 (developer-only table opt-out) and Q7 (glyph-only destructive row actions) are also "open, recommended answer applied".
- A: confirm the recommended answers; close Q5–Q7; delete the drag text from section 5 and index rule UI-TBL-22.
- B: build drag reorder/resize, and amend the 2026-11-09 row.
- ✅ Recommend A: it matches what shipped (#66) and avoids a new interaction on dense tables. Apps: none change.

**C3. May an icon-only glyph use a native tooltip?** ✅ RESOLVED 2026-12-09: A. `oconeco/visibility` now uses the hover card; policy text fixed; test added. The rule says never `title=`, yet the shared visibility glyph (`oconeco/visibility.html`, `th:title`) and the policy text for it use `title`.
- A: switch the glyph to the hover card.
- B: allow `title=` for icon-only glyphs.
- ✅ Recommend A: one tooltip behaviour, keyboard reachable. Apps: the lib template changes once; every app picks it up.

**C4. Which key expands a row and which selects it?** ✅ RESOLVED 2026-12-09: A. Skill and policy now say `x` selects, `e`/F2 expands, Space unbound. The skill says `x` will expand "until settled `x` stays bulk-select and `e`/F2 toggles" (self-contradictory); the policy key table says Space selects; the code binds `x` to select and `e`/F2 to expand.
- A: docs match the code: `x` selects, `e`/F2 expands, Space unbound.
- B: change the code: `x` expands, Space selects.
- ✅ Recommend A: no code change, no retraining. Apps: none change.

**C5. Future dates.** ✅ RESOLVED 2026-12-09: A. Docs say `in 3 d`. Note: `RelativeTime.agoCompact` clamps future instants to "now", so the code does not print this yet (follow-up). The text allows "in 3 days" while tables use the compact scheme (`2 mo`, `10-01`).
- A: compact form ("in 3 d").
- B: keep the long form for future dates.
- ✅ Recommend A. Apps: only pages showing deadlines.

**C6. Density numbers disagree.** ✅ RESOLVED 2026-12-09: A. Padding steps now 4/6/8/12/16; P2 points at the type scale. P2 says body 13–14px and padding steps 4/8/12/16px; the type scale says body 14 and table 12.5; the skill sets table cells at `px-3 py-1.5` (6px, not a listed step).
- A: add 6px to the steps and point P2 at the type scale.
- B: change table cells to a listed step.
- ✅ Recommend A: it documents what ships. Apps: none change.

**C8. Index pages versus "every card is a panel".** ✅ RESOLVED 2026-12-09: A. An index table is not a card; no panel wrapper. Policy says no cards on index pages, and also that any bordered titled box is a panel.
- A: an index table is not a card and sits on the page directly.
- B: wrap index tables in a panel.
- ✅ Recommend A. Apps: none change.

**G1. Operator-settings pages have no rule** ✅ RESOLVED 2026-12-09: B. New policy §6 "Settings pages" and rule UI-FRS-16. SAMlytics `/admin/settings` still to be rebuilt in that repo. (the issue's example: SAMlytics `/admin/settings`, a full-width select plus Save per boolean; not re-verified).
- A: each boolean is an autosave toggle or state pill, no Save button.
- B: define a settings-page pattern: one panel per group, label/control rows, autosave per setting, Save only for dependent multi-field settings.
- ✅ Recommend B (A is its core). Apps: SAMlytics `/admin/settings` is rebuilt; other apps' settings pages need an audit (issues #199–#202 cover app audits).

**G2. Two preference stores.** ✅ RESOLVED 2026-12-09: A. Boundary written in policy §5 "Saved preferences", skill Tables 11, UI-TBL-23 and UI-PNL-05. Tables save to `user_view_prefs`, panels/omnibar/splits/frame to `PanelState`.
- A: bless both and write the boundary (table view = view prefs; layout = panel state).
- B: merge into one store.
- ✅ Recommend A. Apps: none change.

**X1 (C10). Alt+←/→ in the Heuresis dialog shadows browser Back/Forward.** ✅ RESOLVED 2026-12-09: A. Recorded in policy §4 and UI-KEY-04/UI-OMN-04.
- A: accept it, scoped to the open dialog, and add it to the key-collision rules.
- B: pick other keys.
- ✅ Recommend A. Apps: none change.

**X2. When does the pre-Heuresis omnibar text go?** ✅ RESOLVED 2026-12-09: A. Retirement condition noted in policy §7, the skill and UI-OMN-08. The three-mode description is kept for apps not yet on Heuresis.
- A: retire it once corpusminder and fand-app both opt in.
- B: keep indefinitely.
- ✅ Recommend A. Apps: none change.

## Gaps listed, not decided

- G3. No form or create-page layout rule.
- G4. No shared confirm-dialog rule beyond the state pill and action lists.
- G5. No date or number format rule outside tables.
- G6. No chart rule.
- G7. Accessibility beyond contrast and focus (landmarks, reduced motion, screen-reader order).
- Browser support has no rule; folded into in-flight #194 (F4).
- #31 (splitter backlog) and #117 (favicons) are still open although both rules shipped; close or retitle.

## In flight: noted only, not re-decided

These were requested on 2026-12-09 and will change rules above when they land. Flagged ⚠ in the index.

- F1 #191 filters auto-apply (index UI-FLT-*; conflicts with "collapsed by default" if filters open when active).
- F2 #192 smart search box.
- F3 #193 pager: editable page, page-size select, `[`/`]` (UI-PGR-05, UI-KEY-19; skill Tables rule 10).
- F4 #194 panel optimal height, 95% cap, Firefox and Chrome only (UI-PNL-03, UI-PNL-07; creates UI-BRW-01).
- F5 #195 pop-out icon, retire ↗ ("label is the only link", UI-TBL-28).
- F6 #196 frame collapse and focus mode.
- F7 #197 header pinning variants.
- F8 #203 Ask on a full page (reverses "Ask opens in a side panel", UI-OMN-09).
- F9 #204 working indicator.
- F10 #7 shared themes (open though `themes.css` shipped).
- F11 #33 workspace UI.
- F12 #73 mobile epic.
- F13 #151 Heuresis step 3.
- F14 #154 Ask › All forums.
- F15 #31 side-column width backlog.
