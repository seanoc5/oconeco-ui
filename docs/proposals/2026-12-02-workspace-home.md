# Workspace home: the complex-case page, promotion, and navigation — 2026-12-02

**Status: proposal, awaiting Sean (open questions in section 7). Not policy.** Answers oconeco-ui#126 (items 1, 2 and 6 of #33).
The other #33 screens (settings #127, tools menu #128, re-analyze menu #129, empty and error states #130) are separate proposals; this one only leaves room for them.

Builds on: the corpusminder design doc `workspaces-and-tools.md`
(https://github.com/seanoc5/corpusminder-spring/blob/master/docs/design/workspaces-and-tools.md, defaults approved by Sean 2026-11-08), policy section 5 (detail pages, tree tables, sub-tables), section 8 (navigation registry) and `docs/proposals/2026-11-30-omnibar-tabs.md` (Heuresis).
Backend already merged in corpusminder: forum scope read model with `isWorkspace`, ancestors and descendants (#2007), a derived `kind` field in the forum JSON (#2008), tool catalog and effective-tools resolver (#2009). Everything else below is mocked against the design doc and listed in section 8.

**Today's baseline is not captured.** `tests/screens/ux-shots.js` needs `~/.config/oconeco-ux-bot/credentials`, which this worker's machine does not have. To add it later: `node tests/screens/ux-shots.js http://localhost:8085 /forums/1039 --schemes light --full` (a standard forum) plus the id of any forum with sub-forums (on the host the design doc counted: General, App Guides, Society and Politics, FAND). Nothing below depends on pixel details of today's page; where it matters the proposal says "unchanged".

## 1. The rules this design must keep

From the design doc's Q7 table and the #33 brief:

- A forum with **no sub-forums** (standard) looks exactly like today's forum page. The word "workspace" never appears on it.
- A **workspace** is a top-level forum that has sub-forums. Same address, `/forums/{id}`. No `/workspaces` route.
- No umbrella word for workspace, forum, corpus and topic. The UI says each thing's own name, and one breadcrumb.
- Promotion is derived from data: first sub-forum created, the root becomes a workspace and its own topics show as **General**; delete the last sub-forum and it quietly goes back. Nothing is flagged or stored.
- Only level 0 is ever called a workspace. Deeper forums (the host has `level` 4) are "forums" with their own sub-forums nested.
- Visibility is never inherited: the page lists only forums the viewer may read.

## 2. Workspace home (the complex case)

Desktop, 1440 px, `lg` and up. It is a detail page (policy section 5): header panel, then a wide column plus a narrow rail, joined by the existing column splitter.

```
Forums › FAND                                                    (header bar breadcrumb, no second title)
┌ Workspace · [Public] [You: admin] · 5 forums · edited 3 h ago ─────────── [+ New topic] [☰] ┐
│ FAND                                                                                        │
│ Purpose and design notes, one paragraph, capped at 80ch.                                    │
│ Owner      (owner name)         │ Forums   5 (you can read 5)                               │
│ Visibility Public               │ Last post  2 h ago                                        │
└─────────────────────────────────────────────────────────────────────────────────────────────┘
 Search in: [ Whole workspace ▾ ] [ 🔍 search FAND…                                 ] [Search]  Ctrl /

┌ Forums (5) ───────────────────────────────────────┐ ┊ ┌ Settings from workspace ─────────┐
│  Forum               Topics  Last post   You      │ ┊ │ Purpose    set here              │
│  ◇ General             14    2 h ago     owner    │ ┊ │ Template   from workspace        │
│  ▾ ⊞ FAND-ETL           9    1 d ago     owner    │ ┊ │ Tools      3 on · 1 off here     │
│      ⊞ Loads            4    3 d ago     member   │ ┊ │ Members    3 · inherit: off      │
│      ⊞ Parity           6    4 d ago     member   │ ┊ │              (#127 / #128 panels) │
│  ⊞ Country Briefs       7    5 h ago     member   │ ┊ ├ Corpora (union) ─────────────────┤
│  ⊞ Policy & Impact      3    2 w ago     reader   │ ┊ │ fand-docs · from workspace       │
│  Sorting and paging are off in a tree. 6 rows     │ ┊ │ etl-logs  · FAND-ETL             │
└───────────────────────────────────────────────────┘ ┊ └──────────────────────────────────┘
┌ Latest topics, forums you can read (38)  [Forum: all ▾]  🔍 filter ──────────────────────┐
│  Topic                          Forum          Replies  Last post                         │
│  ▸ Parity run 2026-12-01        FAND-ETL          6     2 h ago                           │
│  ▸ Q: where does GDP come from  General           2     3 h ago                           │
│  …  (10 rows, pager top and bottom, "Showing 1–10 of 38")                                 │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

Glyph key for the mock: ◇ is the General row's glyph, ⊞ the forum type glyph (the existing entity icon, which expands the row). The real glyphs come from `oconeco/entity-icons`.

### 2.1 Pieces and the fragments they use

| Piece | What it shows | Existing fragment or kit | New? |
|---|---|---|---|
| Header panel | Type label **Workspace**, visibility and role badges, forum count, "edited 3 h ago" (exact time in the hover card). Title, description, one label/value grid (owner, visibility, forums, last post). Actions: primary **New topic**, then **☰** (Add sub-forum, Settings, Members) | `oconeco/panel :: panelx` (band with `titleAside`, `headerRight`), `oconeco/button :: btn` | no |
| Search strip | **Search in** chooser plus search box, see 2.3 | native `<select>`, `ui/field`-style input; Heuresis launcher on submit | no |
| Forums panel | The forums inside this workspace, General first, sub-forums nested | `oconeco/table` in tree mode (`TableModelBuilder.tree`, policy "Tree tables"), inside a `panelx` | no |
| Latest topics panel | Merged feed of every forum the viewer may read, see 2.2 | `oconeco/table` as a sub-table (prefix `feed`), inside a `panelx` | no |
| Rail | Settings summary with source labels, corpora union with where each comes from | `oconeco/mini-table` cards (`panelx`), content owned by #127 and #128 | no |
| Column split | Wide column against the rail, remembered per user | `oconeco/split :: handle` (already used on corpusminder's forum page) | no |
| Empty and error lines | per section 5 | `oconeco/empty`; inline error with Retry | no |

No new shared fragment is proposed (see 2.2 for the one place that could want one).

### 2.2 The merged feed, "grouped by forum"

The brief asks for a merged feed grouped by forum. The lib has no group-header row, and the policy's sub-table rules already give most of what grouping is for:

- **Default (no new code):** one sub-table, 10 rows, with a **Forum** column (a short label, truncated with "…"), default sort `lastPost,desc`, plus a **Forum** filter chip row when the viewer can read 6 or fewer forums (a combobox above that, per policy "chips only where a column has a handful of values"). Choosing a chip filters the feed to that forum: URL `?feed_forum=<id>`. "Grouped by forum" then means "you can see which forum each topic is in and narrow to one in a click".
- **True grouping (option, needs one lib addition):** a `TableModel` group-header row (forum name, count, "open forum" link) with sort `forum,lastPost`. It would be a reusable piece (the corpusminder inbox could use it too). It is not built in this PR; question A3 asks whether it is worth it.

URL state follows policy P7 and the sub-table prefix rule: `feed_page`, `feed_size`, `feed_sort`, `feed_q`, `feed_forum`, and `forums_q` for the tree. A reload shows the same rows.

**General** is the feed filtered to the root forum: its row in the Forums panel links to `?feed_forum=<rootId>`, not to a new page. The label links stay real links (Ctrl-click opens a new tab), the glyph expands.

### 2.3 Search box and chooser

```
 Search in: [ Whole workspace          ▾ ] [ 🔍 …                          ] [Search]
              Whole workspace
              General (this workspace's own topics)
              FAND-ETL
                Loads
                Parity
              Country Briefs
              Policy & Impact
```

- **Default is the whole workspace** (the design doc's B2 union of corpora). A native `<select>` with `<optgroup>`-style indentation by depth: keyboard, screen reader and phone behaviour come free, and no new component is needed. The label "Search in" is visible (policy: every scope chip names what it scopes).
- **Submit** goes to the same place the header omnibar sends a content search: the Heuresis dialog on the **Content** tab with its Scope row pre-set to the chosen forum (build step 3 of the omnibar proposal). Until step 3 ships the form posts to the page's existing forum search, with `scope=<forumId>` in the URL. Either way the chooser's value is in the URL and Back works.
- **Narrowing from elsewhere:** on a sub-forum's page the same strip is shown with that forum pre-selected and "Whole workspace" one choice up. On a standard forum there is no chooser, only the box, and it searches that forum (today's behaviour).
- **Keys:** `Ctrl`+`/` focuses the box (policy section 4: the page's own search box). `/` still opens the omnibar. The chooser is reached by `Tab`; no new global key.

### 2.4 Breadcrumb

`Forums › FAND` on the root, `Forums › FAND › FAND-ETL` on a sub-forum, `Forums › FAND › FAND-ETL › <topic id>` on a topic (policy: the crumb ends with the id, never a second title). The first crumb stays whatever today's header uses for the list page; the baseline is not captured (see top), so confirm it is "Forums" before building. A crumb for an ancestor the viewer cannot read is replaced by "…" with no name, the same rule #1789 already applies to inherited Purpose labels. On phones the middle crumbs collapse into "…" and only the last two show.

### 2.5 States

| State | What the viewer sees |
|---|---|
| Normal | As the mock |
| Only General so far, one sub-forum just made | Forums panel has General plus the new row; feed unchanged |
| Viewer can read the root but **no** sub-forum | **Render the standard page.** The word "workspace" and the chooser must not appear, otherwise the page tells a reader that hidden forums exist (see A2) |
| Viewer can read only some sub-forums | List and counts include only those; "Forums (3)" counts readable forums, with no "and 2 you cannot see" line |
| Empty feed | `empty` line "No topics yet in the forums you can read." with the **New topic** action and key |
| Search or filter matches nothing | `empty` line stating the filter ("No topics match 'gdp' in FAND-ETL."), with **clear filter** |
| Loading | `hx-indicator` on the feed region only, never page-wide |
| Backend error (scope API down) | Inline error row in the affected panel with **Retry**; the header, breadcrumb and other panels still render. Error pages keep the chrome |
| Anonymous visitor on a public workspace | Public reading rules apply: only public listed sub-forums appear, the chooser lists only them, no New topic or settings actions |
| `feed_forum` names a forum that was deleted or is unreadable | Ignore the parameter, show the whole feed and one muted line "That forum is no longer available." |

### 2.6 Keyboard and mobile (policy P4 and the mobile baseline)

- Tree rows: `↑`/`↓` or `j`/`k`, `←` collapses or goes to the parent, `→` expands or goes to the first child, `Enter` opens the label link, `Ctrl`+`Enter` a new tab, `x` expands the row, `Esc` collapses. Feed rows: the standard table keys (`[` `]` page, `f` filter panel, `i` hover card). All of it comes from `keymap.js` through the existing table kit; this proposal registers no new key.
- **New topic** shows its `<kbd>` hint through `btn(keymapId, …)`. It reuses the key the forum page already binds for it (to confirm in corpusminder before build; this proposal does not invent one).
- Below `lg` (1024 px): the splitter disappears, the rail stacks under the feed, header actions collapse into the ☰ menu except **New topic**. The search strip becomes two rows (chooser above box), both at least 44 px high with a 16 px font. Tables keep their dense form inside a horizontal scroller with a sticky first column (baseline rule 4). Nothing is hover-only: the General row's explanation and the source labels are visible text, not tooltips.
- Focus after a feed swap lands on the table's first row; after a search submit on the results region.

## 3. Standard forum, for contrast (unchanged)

A forum with no sub-forums renders today's page: header panel with type label **Forum**, the topic list, today's rail. The only seam is one **Add sub-forum…** item in the ☰ menu (quiet, listed after Settings), so the way to grow a forum exists without announcing layers to everyone. There is no chooser, no Forums panel, no General label and no breadcrumb change. The new-forum form also lets you pick a parent (existing behaviour); that is the other way in.

## 4. Promotion: the moment a forum becomes a workspace

Nothing is stored, so the UI has to explain the change twice, once before and once after, and then stop talking about it.

**Before saving** (on the new-forum form, as soon as a parent forum that has no sub-forums is picked, in the existing parent field's help text; no extra dialog):

> FAND has no sub-forums yet. Adding this one turns FAND into a workspace: its own topics stay and appear under **General**.

This is the only place the word "workspace" appears before the change, and it appears because the user is about to cause it. It is a muted help line, not a confirmation: creating a forum is reversible (below), so no dialog (policy P6).

**After saving**: the browser lands on the new sub-forum's page as today, and a toast (existing `toast.js`, sent with the `HX-Trigger: toast` header the policy already uses) says:

> FAND is now a workspace. Its 14 topics are under General.  [View workspace] [Undo]

- **View workspace** goes to `/forums/{rootId}`; **Undo** archives the new sub-forum through the existing undo ledger, which demotes the root straight back.
- The toast is the only announcement. No banner, no tour, no "don't show again" state to store.

**On later visits** the root page is simply the workspace home from section 2. The General row is the root's own topics. The ☰ menu on the root gains **Add sub-forum…** exactly as before; nothing is promoted or demoted by visiting.

**Demotion** (last sub-forum deleted or archived): silent. The toast is the ordinary "Archived forum Loads · Undo". On the next load of `/forums/{rootId}` the page is the standard page: Forums panel, chooser, General label and breadcrumb tier disappear; topics stay where they were; bookmarks keep working. A bookmarked `?feed_forum=` or `?scope=` pointing at the gone forum is ignored as in the states table.

Edge cases worth a line each in the build:

- **Two people at once:** user B has the root open as a standard page while user A creates the first sub-forum. B's page does not change until a reload or the next swap; nothing is broken, because the URL is the same.
- **Sub-forum created under a deeper forum:** promotes nothing (only level 0 is a workspace). The parent forum just gets a nested row in its own Forums panel, see A4.
- **Reparenting an existing forum** under a standalone root counts as "first sub-forum created": same toast, sent from the move action.

## 5. Navigation: where "workspace" appears

The registry (policy section 8, rules 1 and 4) has one entry per full-page route with no path variable. `/forums/{id}` has a path variable and is not a new route, so **a workspace gets no sidebar or registry entry of its own**. That is the design doc's "no `/workspaces` route" applied to navigation.

| Place | Standard forum | Workspace | Why |
|---|---|---|---|
| Sidebar menu | **Forums** (unchanged) | **Forums** (unchanged), the list page can show the tree (tree tables, #106), so workspaces are its roots | The calm menu stays as it is; no per-workspace dynamic links, which would be a second hand-kept list (rule 1) |
| Ctrl-K, Pages & Actions | **Forums** | **Forums**, with `workspace workspaces` added to the entry's *keywords* only (the description stays as is, so people with no workspace never read the word) | Rule 2: keywords are what people type; rule 5: a keyword hit still finds the page |
| Ctrl-K / Heuresis, Records tab (`g f`) | `FAND-ETL · Forum` | `FAND · Workspace`; a sub-forum reads `FAND-ETL · Forum in FAND` | The record's own kind comes from the `kind` field (#2008); the parent name needs one more field (section 8, item 1) |
| Page actions (rule 6) | none | none | "New sub-forum" is a create form, not a job or export; rule 6 excludes it. No change |
| Breadcrumb | as today | workspace › forum › topic (2.4) | |
| Profile menu, About | none | none | |

Considered and rejected: a "My workspaces" group in the sidebar (a dynamic second list, against rule 1) and a **Workspaces** menu entry (it would create the word for viewers who have none).

Role parity (rule 3) is unchanged, because no entry is added; the keyword edit rides with the corpusminder nav-migration convention (a Flyway row update on the Forums entry).

## 6. Done-when check

| Required | Where |
|---|---|
| Home, standard case | section 3 |
| Home, complex case | section 2 |
| Promotion, both directions | section 4 |
| Navigation, standard and complex | section 5 |
| Mapped to existing fragments | 2.1 |
| States, keyboard, mobile | 2.5, 2.6 |
| New lib piece with a test | none needed; the one candidate is A3 |

## 7. Open questions for Sean

A. Answer each by its label. Recommendation first, and what happens if you stay silent.

- **A1. Where does the in-page search go on submit?** The box and chooser on the workspace page can (a) open the Heuresis dialog on the Content tab with the scope pre-set, or (b) show results in place on the page. Recommend **(a)**: it is the same tool as the header, and Heuresis step 3 (the scope row) is where "narrow to one forum" is already planned. Silent default: (a), with the page's current forum search as the stopgap until step 3.
- **A2. A reader who can see the root but none of its sub-forums: standard page or workspace page?** Recommend **standard page** (no "workspace" word, no chooser), so the page cannot reveal hidden forums. This needs the backend `kind` or `isWorkspace` to count only forums the viewer may read (section 8, item 2). Silent default: standard page.
- **A3. "Grouped by forum": filter chips and a Forum column now, or group-header rows?** Recommend **chips and a column now**; add a lib group-header row only if you find the feed hard to scan once it has real data. Silent default: chips and column; no lib change.
- **A4. A level-1 forum that has its own sub-forums (FAND-ETL has four): same home layout?** Recommend **the same layout without the word "workspace"** (type label **Forum**, Forums panel for its children, merged feed of itself and below, search chooser scoped to it), since only level 0 is a workspace. Silent default: that.
- **A5. How loud should promotion be?** Recommend a **help line before** and a **toast after** (section 4), nothing persistent. The alternative is a one-time banner on the new workspace home, which needs stored "seen" state per user. Silent default: help line and toast.
- **A6. Add `workspace` to the Forums entry's keywords?** Recommend **yes, keywords only**. The alternative is nothing, which makes Ctrl-K "workspace" find nothing for a person who was told their forum became one. Silent default: add the keyword.
- **A7. Is "Search in" the right label for the chooser?** The omnibar calls the same idea **Scope**. Recommend **"Search in"** on the page (plain words for a form control) and **Scope** inside Heuresis, since the policy keeps those two names for different surfaces. Silent default: "Search in".

## 8. Follow-up suggestions (backend data that does not exist yet)

Nothing is built in corpusminder-spring by this proposal. Items to file there once Sean answers section 7:

1. **Make the workspace flag depend on who is looking.** `isWorkspace` and `kind` come from the tree alone, so a reader of a root whose sub-forums are all hidden would be told it is a workspace. **Do:** have the scope read model (#2007) return `visibleChildForumCount` for the viewer and derive `kind` from it, or expose the count beside `kind`. *(Where: forum scope read model, forum JSON.)*
2. **Palette and Records results need the parent forum's label.** The Records tab wants "FAND-ETL · Forum in FAND". **Do:** add `parentLabel` (omitted when the viewer cannot read the parent) to `/api/nav/palette/entities` forum entries. *(Where: entity jump payload.)*
3. **A topics-per-forum feed endpoint.** The merged feed needs the viewer's readable descendant forums' topics in one sorted, paged, filterable list (`feed_*` params, forum column, reply count, last post). **Do:** a single paged query over `forum_topics` for the forum plus its readable descendants. *(Where: forum detail controller or a new JSON endpoint beside it.)*
4. **Per-forum topic and last-post counts for the Forums panel**, readable-only, in one call rather than one per row. **Do:** extend the scope read model's descendants list with `topicCount`, `lastPostAt` and the viewer's effective role.
5. **Move and create hooks for the promotion toast.** The server must know when a forum create or reparent turns a standalone root into a workspace so it can send the toast. **Do:** compare `isWorkspace` before and after in the create and move actions and send `HX-Trigger: toast` with the topic count.
6. **Keywords migration.** **Do:** one Flyway migration adding `workspace workspaces` to the Forums `nav_entries` keywords (A6). *(Index with `CREATE INDEX IF NOT EXISTS`, none needed here.)*
7. **Today's-baseline screenshots.** **Do:** create the ux-bot credentials file (tests/screens/README.md, one-time setup) and run the screenshot command at the top for one standard and one complex forum, then attach them to this proposal.
