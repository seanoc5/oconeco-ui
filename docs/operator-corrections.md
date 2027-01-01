# Operator corrections and requests, newest first

*A dated history of what the operator (Sean) asked for or corrected, and the rule each one became. Built 2026-12-10 for oconeco-ui#198 from the "Sean" rows of the policy decision log (`docs/oconeco-ui-policy.md` §12) and from issues whose body quotes an operator ask. Rule ids point into [`rules-index.md`](rules-index.md). Quotation marks mean the issue body quotes the operator word for word; otherwise the line is a summary of the record. The policy log has one row per decision, so several rows below share a date; where the log records no reason, none is invented here.*

*Reading tip: "asked" rows start from something the operator saw in an app; "ruled" rows are answers to a question Claude put to them.*

## Asked, not yet a rule (in flight on 2026-12-09)

These were requested on 2026-12-09 and are open issues; they are **not** rules yet and this index does not decide them (see the review proposal, section "In flight").

| Date | What was asked | Issue |
|---|---|---|
| 2026-12-09 | Filters should apply on change, with no "Filter" button, in their own collapsible card. Seen on fand-app `/desk`: changing Stage from All to 0 "did nothing until Filter was clicked", and the button did not look clickable. | #191 |
| 2026-12-09 | Panels open at their optimal height, capped at 95% of the window; supported browsers are recent Firefox and Chrome only. | #194 |
| 2026-12-09 | A clear pop-out icon on every row that opens the detail page; row click expands; retire `↗`. | #195 |
| 2026-12-09 | Collapse the left menu to icons, and a focus mode that hides menu and right panel. | #196 |
| 2026-12-09 | Header pinning variants: always pinned, scrolls away, pinned on large (hides on scroll on phones). | #197 |
| 2026-12-09 | Ask answers on a full page (per-user setting, default full page) with a hand-over from the side panel. | #203 |
| 2026-12-09 | An animated, coloured "working" indicator with step, elapsed time and Stop for Ask and other LLM waits. | #204 |
| 2026-12-09 | Review the guidance itself: rules index, corrections history, contradictions and gaps (this document). | #198 |

## Became rules

| Date | Correction or request | Rule ids | From |
|---|---|---|---|
| 2026-12-31 | Charter and policy alignment (answered 2026-12-12 as A1=a and A5=a; addenda approved 2026-12-28): a one-page Charter on top; two border strengths and at most two coloured signals per table row; Workspace Mode vs Public / Viewer Mode; the first table row within ~160px of the top; empty, 403, 404 and 500 pages stay in the app chrome with one plain sentence and one next click; plus conflict order, page colour budget, five-layer guidance, readable prose width, four visible surface tiers, no stretched narrow tables, and dropping "≥25 rows at 1080p". | UI-GEN-16 … UI-GEN-21, UI-COL-13 … UI-COL-15, UI-TBL-66, UI-TBL-67, UI-GEN-02 | #261 |
| 2026-12-31 | Every card needs a visible way to find its explanation, and a dense settings card needs a short form (asked 2026-12-30 on the Solr tuning page; he had not discovered the hover-only help): an `i` "About this card" button on every titled card, and Compact / Expanded (default Compact) for cards with many settings. | UI-PNL-15, UI-PNL-16 | #423 |
| 2026-12-29 | Six first-draft rules changed ("yes 381"): larger text (body 15px, tables at least 14px, labels at least 12px; 14px "seems small to me"), search home page exempt from density, Ask on a full page ("full page, not right side bar"), pager at the bottom and "also at the top if space allows", checkboxes only where a bulk action exists, and a confirmation before restarting or redeploying an app. | UI-COL-09, UI-GEN-03, UI-OMN-09, UI-PGR-04, UI-TBL-43, UI-FRS-02 | #381 |
| 2026-12-29 | Footer is optional: the rule said "no footer on working pages", which Sean had not asked for; his 2026-10-31 request was only that a footer stay plain. | UI-FRM-09 | L3, corrected 2026-12-29 |
| 2026-12-28 | Status columns show a coloured glyph plus a short word (`Failed`, `Running`, `Pending`), ruling B1 on tension T3 of the #330 deep dive; the compact-glyph rule of 2026-12-08 now applies to metadata columns only (Visibility, Owner, Pipeline stage, Notes presence, Content type with optional legend). | UI-TBL-65, UI-TBL-15, UI-TBL-16 | #337 |
| 2026-12-20 | Active tabs & visual hierarchy: "make 'active tab' more visible" — banned surface-on-surface (`bg-surface` vs `bg-surface-2`) + thin hairline tabs and muted inactive tab labels; required solid high-contrast active fill (`bg-accent text-accent-ink font-semibold`, ≥ 3:1 vs strip), full `text-ink` on clickable inactive tabs, and shareable `?tab=<key>` URL param overriding server-side remembered last tab. | UI-GEN-13 | operator 2026-12-20 |
| 2026-12-18 | Corpora page density & clarity review (`/corpora`): blank cells instead of `—`/`--`/`not analyzed` filler (reverses 2026-12-07 `—` rule), explanatory formatted HTML tooltips via native `oconeco/hover-card` (never echo the label; header help on primary column too; optional Key/Legend; no cross-app Tippy dependency), compact Owner glyph distinguishing human vs. bot/API client vs. shared with identity in hover, and exposing all reasonable filter-friendly fields in the filter card. | UI-TBL-10, UI-TBL-11, UI-TBL-64, UI-GEN-06, UI-COL-11, UI-FLT-09 | operator 2026-12-18 |
| 2026-12-09 | A smart search box: search-as-you-type over title and description with suggestions. | UI-FLT-06, UI-FLT-07, UI-FLT-08 | #192 |
| 2026-12-09 | Pager: an editable page number, a page-size selector in the pager, `[` / `]` wired in the lib. Reverses "never a separate page-size select". | UI-PGR-05, UI-KEY-19 | #193 |
| 2026-12-08 | Click feedback. On kdeyoga clicks often take several seconds, and "I can't tell if the app 'saw' it and is processing, or if I mis-clicked." Became a global progress bar and busy state. | UI-TPL-10 | #189 |
| 2026-12-08 | Row states. "One style for hover, and a more heavy style for clicked/selected." Became `--row-hover` vs `--row-selected` plus the muted chevron cue. | UI-TBL-13, UI-TBL-14 | #178 |
| 2026-12-08 | Glyph cells. "Use icons for status and categories, especially when we have a manageable size of options. 'Type' should be small glyphs (color aided?) with tooltip hovers." Also dates as two compact lines. | UI-TBL-15, UI-TBL-16, UI-TBL-17 | #179 |
| 2026-12-07 | Panel review of corpusminder `/forums/1052` and `/content/373450`: resizing only added blank space, the chevron was the only way to fold a card, nothing said what a card was for, "Show all" was unwanted, every column should sort, the fact grid should use the width, Delete should be quiet, every button is `oconeco/button`, tooltips are never `title=`. Seven decisions in one log row. | UI-PNL-07, UI-PNL-08, UI-PNL-09, UI-TBL-31, UI-TBL-03, UI-GEN-06, UI-DET-05, UI-DET-06, UI-DET-07 | #180, #181 |
| 2026-12-07 | Table lib pass from reviewing `/forums?view=tree`: compact dates (`2 mo`, `10-01`) with the full date in the hover, muted empty and zero cells, visible row hover, column header hover cards, no fake expand glyph. | UI-TBL-09, UI-TBL-10, UI-TBL-11, UI-TBL-14 | #176 |
| 2026-12-07 | Word clouds. "Can we have the word/term size related to occurrence count?" Became three rank tiers. | UI-VIZ-01 … UI-VIZ-04 | #168 |
| 2026-12-07 | Visibility column. "Use small/compact icons/glyphs rather than larger words. Use color coding as well. Private could be red, orange, or perhaps purple; public is fine as the standard theme font colour." Became the lock/globe glyph with a purple token. | UI-TBL-18 | #166 |
| 2026-12-06 | Template lint for giant boxes: a `whitespace-pre-wrap` on a `<dd>` around child tags made every row ~110px tall. Decided: put pre on the text leaf. | UI-DET-15 | #160 |
| 2026-12-05 | Heuresis build step 2b: the Web tab (tab set and naming approved 2026-11-30); the "Meaning, not just words" checkbox followed 2026-12-06. | UI-OMN-02, UI-OMN-06 | #150, #156 |
| 2026-12-04 | Empty cards start collapsed and the viewer's choice sticks; a Basic/Advanced toggle for detail pages. Prompted by corpusminder's question page, where three empty cards pushed the answer down. | UI-PNL-11, UI-PNL-12 | #142 |
| 2026-12-01 | The omnibar becomes the floating, tabbed Heuresis dialog (step 1); the header input is a launcher only; All never switches to Ask by itself. | UI-OMN-01, UI-OMN-03, UI-OMN-04, UI-OMN-05 | #123, proposal `2026-11-30-omnibar-tabs.md` |
| 2026-12-01 | Widget keys vs shortcuts: a raw listener handling only one control's own keys is allowed with a `keymap-exempt` marker. | UI-KEY-02 | #122 |
| 2026-11-30 | Page actions in the palette: "help me find, not help me execute". | UI-NAV-06 | cm#3395, cm#3408, #119 |
| 2026-11-29 | One distinct favicon per app, linked from every layout; no dev/test variant for now. | UI-FRM-08 | #117 |
| 2026-11-28 | Row glyph expands, label links, no chevron column. Sean asked while looking at corpusminder's forums list; he also asked that the row's notes/details glyph toggle the expansion. This reversed the 2026-11-19 "glyph is the only link". | UI-TBL-28 | #107 |
| 2026-11-28 | Item count: the filtered count at the bottom always ("0 items" included) and at the top on `xl` for 6+ content columns. Stated as "Operator rule, 2026-11-28". | UI-TBL-44 | #102 |
| 2026-11-28 | Long-running job status must show verifiable progress. Operator feedback from SAMlytics on 2026-11-13: Term Triage showed only "Job 4962: RUNNING" for a 32,118-document run. | UI-JOB-01 … UI-JOB-06 | #72, sam#713 |
| 2026-11-28 | Mobile-safe baseline: eight rules define "doesn't break on a phone"; dedicated mobile views stay later. | UI-MOB-01 … UI-MOB-10 | #74 |
| 2026-11-28 | Tree tables: a hierarchy is `oconeco/table` in tree mode, not a separate widget. | UI-TBL-46, UI-TBL-47 | #106 |
| 2026-11-24 | A status pill is its own toggle. Operator on corpusminder `/admin/api-clients`, 2026-11-17: "merge the text link to change with the status pill, eg: for 'Status' remove the 'Enable/Disable' link that toggles the status, and just make the 'Status' pill clickable and toggle between the two alternatives. Similar for Routing Opt-in." | UI-FRS-12, UI-FRS-13, UI-FRS-14 | #77, cm#2710 |
| 2026-11-19 | Full tables with one-line rows (prompted by corpusminder's Discussion table and SAMlytics' watchlist workspace): full by default, content never sets width, click to expand, glyph actions, compact freshness dates, a snippet-line exception. Same day: row verdict vs boost/bury (Q8), click on long text (Q9), boost/bury on selected text and search highlights (Q10), deadlines green/brown (never blue or red). | UI-TBL-25 … UI-TBL-41, UI-DET-03, UI-DET-04 | #80 |
| 2026-11-17 | Column splitter built for main-versus-rail width. | UI-PNL-04 | #75 |
| 2026-11-12 | Every card is a panel, height resize on by default, prompted by corpusminder's forum page whose main cards were hand-built and did not collapse. | UI-PNL-01, UI-PNL-02, UI-PNL-03 | cm#2343 |
| 2026-11-09 | Column ordering: viewers reorder columns, not just show or hide them (Sean approved 2026-11-09). | UI-TBL-21 | #66 |
| 2026-11-08 | Panel heading level and title slot. Operator ruling 2026-11-08: "Yes: `panel` gets an optional heading-level parameter, default `h2`." | UI-PNL-01 | #5 |
| 2026-11-08 | Colour meanings precedence; brand colours in one file; dark-menu active-item stripe; display taxonomy is opt-in; the navigation registry and palette rules (proposed by Claude, then decided). | UI-COL-06, UI-COL-05, UI-FRM-12, UI-PNL-13, UI-NAV-01 … UI-NAV-08 | #53, #51, #52, #4, #1 |
| 2026-11-07 | Collapsible, resizable panels, state per user and server-side, never `localStorage` (Q3). | UI-PNL-02, UI-PNL-05 | #32 |
| 2026-11-05 | Tailwind 4 is the standard; the Bootstrap apps move straight to it. | UI-TPL-01, UI-TPL-02 | PR #9 F5 |
| 2026-10-31 | Frame, footer, right column, gold: one frame colour, a plain footer (no emphasis, no colour of its own), no right-hand menu, gold is a highlight only. Also the panel title slot (`panelx`, H1). | UI-FRM-07, UI-FRM-09, UI-FRM-10, UI-COL-07 | cm#1785 (L3) |
| 2026-10-22 | Detail-page layout (header panel, wide column plus rail, band-header panels, action rows with cost tags, accent links, inline errors) from the question and corpus review rounds. Same day: trailing slashes 308-redirect to the slash-free URL. | UI-DET-01 … UI-DET-14, UI-TPL-06 | cm#1476, cm#1492 |
| 2026-10-21 | Sub-tables: lists inside a detail page are real tables (10 rows, scroll inside the panel, pager, sortable, search-as-you-type, prefixed URL params). | UI-TBL-48 … UI-TBL-55 | sub-tables row |
| 2026-10-17 | Dark app-colour menus now (SAMlytics teal replaces dark grey), ahead of the Tailwind move. | UI-FRM-12 | colour rows |
| 2026-10-15 | Guidance moves to the oconeco-ui repo; app colours and shared layout; spring-search-tempo slate/indigo; 44px header confirmed; one accent per theme; undo retention (larger of 50 groups or 24h). | UI-GEN-07, UI-GEN-10, UI-FRM-01, UI-FRM-11, UI-FRM-12, UI-COL-04, UI-FRS-09 | cm#1326 |
| 2026-10-14 | Page size default 20, choices 10–200, 500/1000 for POWER_USER+, server clamp; undo uses its own `edit_event` ledger; autosave is `PATCH /x/{id}/field/{field}`; pilot on forum detail. | UI-PGR-02, UI-PGR-03, UI-FRS-05, UI-FRS-09, UI-FRS-10 | cm#1329, epic cm#1324 |
| 2026-10-08 | Sidebar command button above the Focused/Complete toggle; saved view prefs replace the whole view and are read only on a fresh load. | UI-FRM-06, UI-TBL-23, UI-TBL-24 | decision log |
| 2026-10-07 | The first policy: Q1–Q12 answered (Tailwind for all, `Ctrl`+`J` for Ask, `/` always the omnibar, side-by-side search compare, logo always home, undo scope, quiet autosave, themes later, mobile later); shortcut profiles; remove corpusminder's Ctrl+1–4 / Alt+F/C/T collision now; JEV shelved; guidance home as a user-level skill. | UI-KEY-03, UI-KEY-04, UI-KEY-06 … UI-KEY-14, UI-OMN-10, UI-OMN-13, UI-TBL-06, UI-FRM-02, UI-FRS-08, UI-GEN-01 | cm#1059, Q1–Q12 |

## Not in this history

- **Rules with no recorded operator quote.** Several rules came from Claude's proposals that Sean accepted in one line (for example UI-KEY-21/22 from #162/#164, UI-TPL-05); the issues show no operator wording, so they are not listed above. The index's `From` column still names their issue.
- **The issue and PR trail is richer than the log.** Closed issues for lib behaviour (#8, #11–#26, #41–#47, #59) fixed bugs and made no rule; they are not corrections.
