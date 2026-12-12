# civicstrata UI/UX audit, 2026-12

Audited: app code `seanoc5/civicstrata` at 8246f9a; live build at http://kdeyoga:8083 (older than HEAD, see Method). Read-only: no app code changed, only GET requests made.

## Bottom line

**Signed-in pages are now audited: the `ux-bot` account (role USER, "Data Viewer") signs in, sees 22 pages, and 19 pages (18 that render plus the 500 error page) were screenshotted at 1440 and 390, light and dark (76 PNGs, `shots/si-*`).** Part 1 (public pages) is unchanged below. What the signed-in pass added: 9 new findings (S1 to S9), 5 of them red, plus one change to an old finding (F4 is resolved, F2 now confirmed on every signed-in page).

- Of 59 page routes probed (GET only): 23 return 200 (22 page templates), 1 returns a server error, 35 return 403 "not visible at ux-bot's role" (32 templates) (analysis, behavior, canvass, compare, elections, voters, admin), and 91 template rows were not probed (admin, fragments, `/districts`, `/investors`: see S9).
- civicstrata uses none of the shared library content fragments: 0 of 121 full pages use `oconeco/table`, `panel`, `field` or `button`. This is expected until the Tailwind 4 move (UI-TPL-02), so it is a Decide, not a defect.
- 473 GET routes: 137 return a full page, 98 are htmx fragments only (a route can be both), 200 are API, 36 redirect.

### Top 10 findings (merged: part 1 F-ids and signed-in S-ids)

| # | Sev | Finding | Kind |
|---|---|---|---|
| 1 | 🔴 | **F2** On phones the fixed menu button covers the first heading on every page, signed-in pages included (19 of 19 checked) | Do |
| 2 | 🔴 | **S1** `/my/contributions` returns HTTP 500, and the Help page offers it as a card | Do |
| 3 | 🔴 | **S9** Requesting `/districts` took the whole app offline twice (1 to 5 minutes each); cause not established | Do |
| 4 | 🔴 | **S3** Lean map shows "Error loading map data, HTTP 404" with the default county filter | Do |
| 5 | 🔴 | **S2** Text colours fail contrast: Turnout % 1.6:1, inactive tabs 1.1:1, outline-warning and outline-info buttons 1.6 to 2.0:1 | Do |
| 6 | 🔴 | **S4** Raw codes shown to users: state "12", county "031", "COUNTY", "1 elections", "?" category | Do |
| 7 | 🔴 | **F1** Register form labels break mid-word; the same row is used on 5 pages | Do |
| 8 | 🔴 | **F3** On phones the address box on Find My Representatives shrinks to about 90 px | Do |
| 9 | 🟡 | **S5** `/officials/offices` renders all 611 rows in one page with no pager | Do |
| 10 | 🟡 | **F7** Phone header hides county and year selectors, so county cannot be changed on a phone | Decide |

Next in rank (not in the top 10): F5 raw JSON on `/verify-email`, F6 "999 - None" error page, S6 parcels page layout, S7 colour use, S8 phone tables, F8 native `alert()`/`confirm(`, F9 styling in templates, F10 no shared components. F4 (bot cannot sign in) is resolved; see "Signed-in pages".

Also noted: the repo's screenshot tool login fails for any app whose `/` is public (F11, tooling, Do).

## Coverage

| Item | Result |
|---|---|
| Routes extracted | 473 GET (235 page or fragment view, 200 api, 36 redirect, 2 unknown) |
| Full-page templates inventoried | 121 pages, 25 fragments |
| Pages using shared lib content fragments | 0 (1 uses `oconeco/theme-picker`) |
| Pages screenshotted | 8 public pages x 2 widths x 2 schemes = 32 PNGs (`shots/<slug>--*`); 19 signed-in pages x 2 widths x 2 schemes = 76 PNGs (`shots/si-<slug>--*`); `shots/` is 7.4 MB |
| Logged-in pages screenshotted | 19 pages (see "Signed-in pages"); 1 of them is the 500 page. Visible (200) but not shot: `/registration/trends` and `/district/insights` (full pages, skipped for time and S9), `/agent/byok`, `/registration/data`, `/registration/check-freshness` (fragments) |
| Dark mode | Inconclusive: live build is older than HEAD and has no theme CSS, so light and dark captures are byte-identical |

Screenshots are in `shots/` named `<slug>--<width>-<scheme>.png`; phone shots are downsized to 585 px wide (390 CSS px at 1.5x). Measurements per capture are in `measurements.tsv`.

## Method and caveats

- **Live build is stale.** Served HTML has no `data-theme`, no `/oconeco/js` and no tailwind link, and `/css/tailwind.css` returns 404. Visual findings describe the live build; code findings describe 8246f9a.
- **Login.** The repo's `tests/screens/ux-shots.js` logs in by visiting `/`, which redirects to the public dashboard, so Keycloak is never reached and the saved session is empty (F11). `tools/capture.js` logs in from `/profile` instead. Keycloak then succeeds, and civicstrata sends the user to `/login/sso-error?code=idp_email_unverified` (check at `base/security/CustomOidcUserService.kt`). **Update 2026-12-11:** after the operator verified the bot's email in Keycloak, the login succeeds and lands on `/getting-started`.
- **Cookie.** The SESSION cookie is `Secure`, so Chrome drops it over plain http. Capture launches Chrome with `--unsafely-treat-insecure-origin-as-secure` for the LAN URL. This is a test-browser flag; nothing on the server was bypassed. The public URL is behind Cloudflare Access and was not used.
- **Dark** was simulated by setting `data-theme=night` in the page only (nothing saved).
- Extraction is by regex (`tools/*.pl`): some routes in multi-class files may be missed (550 `@GetMapping` occurrences vs 473 routes extracted).
- Per-page counts include the page template and the app fragments it includes, not the layout.
- Confirmed in the signed-in pass: `ux-bot` has role USER ("Data Viewer", shown on `/profile` under Account Status). Everything in analysis, behavior, canvass, compare, elections, voters, turnout/analysis and the 12 admin pages probed returns 403 (35 routes in all). Those pages are listed as "not visible at ux-bot's role" in `page-scorecard.tsv` and were not worked around.

## Inventory (`page-inventory.tsv`, `page-scorecard.tsv`)

| Measure | Count |
|---|---|
| Full pages / fragments | 121 / 25 |
| Pages using a shared lib content fragment | 0 |
| Pages using the app's own form row (`fragments/forms`) | 5 (login, register, user add, user edit, profile) |
| Pages including the app todo widget | 119 (via layout) |
| Pages with at least one raw `<table>` | 70 (124 tables in total) |
| Pages with a Bootstrap card | 112 |
| Admin pages | 58 of 121 |

Nav is a Kotlin `NavRegistry` (~95 entries) that drives both sidebar and palette (UI-NAV-01 met).

Busiest pages by hand-built cards: behavior/dashboard 25, admin/voter-geocoding-batch 18, dashboard/index 18, admin/voter-parcel-matching 17, admin/data-import 15.

Key pages (route: template): /voters voter/list (485 lines), /parcels parcel/list (797), /officials officials/list (480), /behavior/apathy behavior/dashboard (1,340 lines, 13 tables, 25 cards, 5 filter forms), /districts admin/districts-list.

## Grep counts (`grep-counts.tsv`, 169 files)

| Smell | Total | Rule |
|---|---|---|
| Hand-built `.card` | 714 | UI-PNL-01 |
| `↗` glyph | 0 | met |
| `<select>` for a two-state value | 17 | UI-FRM (toggle) |
| `title=` attributes | 213 | UI-GEN (tooltips) |
| Raw `addEventListener('keydown'` | 1 (`ts/command-palette.ts`) | UI-NAV (keymap.js) |
| `localStorage` | 31 (16 in `ts/sidebar.ts`) | UI-GEN-06 |
| `hx-confirm` / `confirm(` | 23 (13 true `hx-confirm`, 32 native `confirm(` counted across all templates) | UI-DET-06 |
| Raw `<table>` | 168 | UI-TBL |
| Filter forms with a submit button | 21 | UI-FRS-03 |
| `btn-danger` | 6 | UI-DET-06 |
| Inline `style=` | 414 | UI-TPL-07 |
| Inline `onclick` | 199 | UI-TPL-12 |
| Bootstrap modals | 106 | |
| Native `alert(` | 111 in 28 files | |
| Templates with `<style>` | 56 | UI-COL-01 |
| Literal hex colours | 543 | UI-COL-01 |

Top files: raw tables behavior/dashboard 13, admin/districts-detail 8; `title=` admin/parcels/industry 15, admin/buckets/list 13; two-state selects admin/buckets/view 6.
Note: the `hx-confirm` column in `grep-counts.tsv` also counts native `confirm(`; the 13 vs 32 split comes from a separate count.
Third-party scripts: 20 unpkg and 6 jsdelivr CDN tags in templates (UI-TPL-07/12 favour vendored assets).

## Findings

### F1 🔴 Register labels break mid-word (shot: `register--1440-light.png`, `register--390-light.png`)
- **User sees:** "Userna/me*" and "Passwor/d*" split across two lines in a narrow card.
- **Rule:** UI-FRS-15, UI-MOB-07. **URL:** /register.
- **Cause:** `templates/fragments/forms.html` `inputRow` uses `col-md-2` label and `col-md-10` field, while register's address row uses 3/9.
- **Do:**
  - Goal: labels never break mid-word; label column wide enough or stacked above the field below lg.
  - Constraints: fix in `inputRow` once (used by login, register, user add, user edit, profile); no per-page overrides.
  - Acceptance criteria: no label wraps mid-word at 1440 and 390 on those 5 pages; screenshot both widths.
  - Pointers: `templates/fragments/forms.html`, `registration/register.html`.

### F2 🔴 Phone menu button covers page content (shots: `dashboard--390-light.png`, `register--390-light.png`)
- **User sees:** a 40 px button floating over the first heading and icon.
- **Rule:** UI-MOB-04 (menu button lives in the header). **URL:** every page.
- **Cause:** `.mobile-sidebar-toggle` is `position: fixed` in `scss/_sidebar.scss` (about line 815).
- **Do:** Goal: move the toggle into the header; use Bootstrap offcanvas per `docs/mobile-baseline.md`. Constraints: 44 px target, keep the Ctrl-K palette. Acceptance criteria: nothing overlaps content at 390 on any page. Pointers: `layout/base.html`, `scss/_sidebar.scss`.

### F3 🔴 Find My Representatives address box is squeezed on phones (shot: `find-my-representatives--390-light.png`)
- **User sees:** the only public task has an input about 90 px wide showing "Enter".
- **Rule:** UI-MOB-07. **Cause:** `public/find-representatives.html` lines 55-85 put icon, input and button in one `input-group-lg` row.
- **Do:** Goal: full-width input with the button below it under md. Acceptance criteria: placeholder fully readable at 390.

### F4 ✅ Audit account cannot sign in (resolved 2026-12-11; refusal shot: `login_sso-error_code_idp_email_unverified--*.png`)
- **Cause:** `ux-bot` Keycloak email unverified; app refuses (`CustomOidcUserService`).
- **Decide:** (a) mark the bot's email verified in Keycloak, then re-run; (b) also grant a higher civicstrata role so POWER_USER and ADMIN pages can be captured (privilege cost: the bot gets read access to voter data); (c) leave as is. Recommend (a) now and (b) only if the operator accepts the data exposure; a read-only role is preferable. Default if silent: nothing changes and the follow-up audit stays blocked.

### F5 🟡 Missing parameter returns raw JSON (shot: `verify-email--390-light.png`)
- **User sees:** unstyled JSON naming `EmailVerificationController` and `verifyEmail`.
- **Rule:** UI-DET-13; also an information leak. **Cause:** `base/util/WebAdvice.kt` `handleMissingParameter` (about lines 140-190) returns a map for non-htmx requests.
- **Do:** Goal: browsers get the standard error page; JSON only for API paths; drop controller and handler names. Acceptance criteria: GET /verify-email without a token renders the error template with HTTP 400.

### F6 🟡 Error page says "999 - None" (shot: `error--1440-light.png`)
- **Cause:** `templates/error.html` prints raw status and error. `HtmxErrorController` forces htmx errors to HTTP 200.
- **Do:** Goal: a human sentence per status, no "None"; htmx errors keep their real status where the client allows. Pointers: `error.html`, `base/HtmxErrorController.kt`. The 404 page (`cite_x--1440-light.png`) is fine apart from the stale "© 2025" footer.

### F7 🟡 County and year selectors hidden on phones
- **User sees:** only "Florida"; county cannot be changed. **Rule:** UI-MOB-06 (no action reachable only on desktop). **Cause:** `layout/base.html` hides them below lg and md.
- **Decide:** (a) move them into the menu drawer; (b) a single "Geography" button opening a sheet. Recommend (a): lowest effort. Default if silent: stays.

### F8 🟡 Native alert and confirm (code only)
- 111 `alert(` calls in 28 templates; 32 `confirm(` in 13 templates; 6 `btn-danger` placements.
- **Rule:** UI-DET-06, UI-GEN-02. **Do:** Goal: replace with inline messages and the shared confirm pattern, starting with admin/voter-parcel-matching, admin/voter-geocoding-batch, admin/candidate-detail.

### F9 🟡 Styling lives in templates (code only)
- 56 templates have `<style>`, 543 hex colours (for example `voter/list.html` defines vote and party colours inline), 414 inline `style=`.
- **Rule:** UI-COL-01, UI-TPL-07. **Decide:** (a) fold into the Tailwind theme tokens during UI-TPL-02; (b) separate cleanup now. Recommend (a): a colour pass before the migration would be redone. Default if silent: (a).

### F10 🟡 No shared components yet (code only)
- 0 of 121 pages use shared lib fragments; 714 cards, 168 raw tables; 21 filter forms with a submit button (UI-FRS-03: filters apply live).
- **Rule:** UI-TPL-02 says apply behavioural rules with existing CSS until the Tailwind move. **Decide:** order of migration. (a) public pages first (3 findings above are there); (b) the four big list pages (/voters, /parcels, /officials, /investors); (c) admin last. Recommend (a) then (b). Default if silent: no migration scheduled.

### F11 🟢 Repo screenshot tool login defect (tooling)
- `tests/screens/ux-shots.js` visits `/`; for apps with a public `/` it never reaches Keycloak. **Do:** start login from a protected path, configurable per app. Pointers: `tests/screens/ux-shots.js`; working version in `tools/capture.js`.

### Other findings

- 🟡 /dashboard (anonymous): mostly empty page, 40 px h1, no breadcrumb (UI-FRM-03), no header omnibar (UI-FRM-01), footer on a working page (UI-FRM-09), body text 16 px against the 13-14 px rule (UI-GEN-03).
- 🟡 Sidebar "Create Account" is clipped by the "Free" pill (`cite_x--1440-light.png`).
- 🟢 Login and sso-error pages use a bare public layout; form fields not aligned with the heading.
- 🟢 Phone touch targets under 44 px on /dashboard (7 of 7 measured).

### What is working

- No horizontal scroll on any captured page at 390.
- Zero `↗` glyphs; one raw keydown listener (command palette only).
- Nav driven by one registry.

## Signed-in pages

### Login and role
- **Login confirmed:** `ux-bot` signs in through Keycloak and lands on http://kdeyoga:8083/getting-started (HTTP 200). `/profile` shows Roles **USER**, Access Level **Data Viewer**, Status Active. No higher role was requested.
- **How:** `tools/capture.js login` (starts at `/profile`; Chrome flag for the Secure cookie, see Method). The repo's `tests/screens/ux-shots.js` still cannot do it (F11); a second wrinkle found here: over plain `http://kdeyoga:8083` the SESSION cookie is dropped, giving `/login/sso-error?code=authorization_request_not_found` instead of a signed-in page. `http://localhost:8083` on the same machine also works because Chrome treats localhost as secure.
- **Reach:** 59 page routes probed with GET only. 23 return 200, `/my/contributions` returns 500, 35 return 403 (analysis, behavior, canvass, compare, elections, `/voters`, `/turnout/analysis`, 12 admin pages). The scorecard marks them "403 not visible at ux-bot role". 91 scorecard rows are "not probed": admin pages beyond the 12 probed, fragments, and `/districts` and `/investors` (see S9).
- **Screenshotted (19):** `/dashboard`, `/getting-started`, `/find-my-representatives`, `/maps`, `/maps/alignment`, `/maps/blockgroups`, `/maps/geocode`, `/maps/schools`, `/officials`, `/officials/offices`, `/parcels`, `/profile`, `/profile/mcp-tokens`, `/profile/tokens`, `/registration/intensity`, `/registration/lean`, `/turnout`, plus `/agent` and `/my/contributions` (the 500) = 19 pages, 76 files in `shots/si-*`. Pick was nav order (sidebar: Find My Reps, Help, Maps, Parcels, Officials, Agent) plus the pages the Help page promotes.
- **Dark mode is still inconclusive:** with `data-theme=night` set in the page, only the sidebar recolours; page content stays white. The live build has no night theme for content (same as part 1), so dark findings are limited to "sidebar only".
- **Scorecard:** `page-scorecard.tsv` has 8 new columns (`live_url`, `live_status`, `shot_both_widths`, `live_rows`, `small_targets_390`, `visible_targets_390`, `live_sev`, `live_note`).

Rule ids below are the ones part 1 already used; "no rule: gap" means `docs/rules-index.md` has nothing that covers it.

### S1 🔴 My Contributions page returns HTTP 500 (shot: `si-my_contributions--1440-light.png`, `si-my_contributions--390-light.png`)
- **User sees:** a red "Internal Server Error" banner, a 500 heading and "The page you are looking for is not available right now" (that wording is for a missing page, not a server error). The Help page (`/getting-started`) offers this page as a card with an "Open" button.
- **Rule:** UI-DET-13 (error pages). **URL:** /my/contributions. Cause of the 500 not established (read-only; server log not seen).
- **Do:**
  - Goal: `/my/contributions` renders for a USER with zero contributions (empty state) instead of a 500; the error page says what went wrong ("Something broke on our side") and offers a retry.
  - Constraints: fix the cause, not the card; keep the Help card.
  - Acceptance: GET /my/contributions as ux-bot returns 200 with an empty state; error template distinguishes 404 from 500 wording.
  - Pointers: `my/contributions` template, its controller, `templates/error.html`.

### S2 🔴 Text colours that cannot be read (shots: `si-turnout--1440-light.png`, `si-officials--1440-light.png`, `si-maps_blockgroups--1440-light.png`, `si-dashboard--1440-light.png`)
- **User sees:** Turnout % values in pale yellow on white (contrast 1.63:1, 4.1% to 5.7% down the whole column); the inactive "Offices" / "Officials" tab almost invisible (text rgb(232,240,248) on white, about 1.1:1; the user cannot see there is a second tab); "Load by GEOID" outlined yellow button 1.63:1; "Maps" outlined cyan button on the dashboard 1.96:1.
- **Rule:** UI-COL-01 (colour via theme tokens), plus WCAG 1.4.3 (4.5:1 for text). Measured with computed styles on the live build. **URLs:** /turnout, /officials, /officials/offices, /maps/blockgroups, /dashboard.
- **Do:**
  - Goal: no text under 4.5:1 on any signed-in page; inactive tabs readable; warning and info colours used as fills, not as text or outline on white.
  - Constraints: do it in the theme or tab component once, not per page; check light and the night theme.
  - Acceptance: a contrast check over the 19 pages in `shots/si-*` finds nothing under 4.5:1 for text; inactive tabs measure at least 4.5:1.
  - Pointers: `text-warning` on the turnout percent cell, `.nav-link` in the tab bar (`officials/list`, `officials/offices`), `btn-outline-warning`, `btn-outline-info`.

### S3 🔴 Lean map fails to load on the default view (shot: `si-registration_lean--1440-light.png`)
- **User sees:** inside the "Partisan Lean Map" card a red triangle, "Error loading map data, HTTP 404", a Retry button and the hint "Try filtering to a specific county for better performance", while the county filter already says 031. Two console errors on load.
- **Rule:** UI-DET-13 (clear error with a way forward); the hint contradicts the state. **URL:** /registration/lean (Geographic Level Precinct, County 031).
- **Do:**
  - Goal: the lean map loads for Precinct level with county 031, or shows a specific message when it cannot; no hint that repeats what the user already did.
  - Constraints: find which request returns 404 (map data endpoint) before changing the page.
  - Acceptance: no console errors on load of /registration/lean at the default filter; Retry either works or is hidden.
  - Pointers: `registration/lean` template and the map data endpoint it calls. Note the Intensity page (same filters) loads its map fine.

### S4 🔴 Raw codes shown where names belong (shots: `si-turnout--1440-light.png`, `si-parcels--1440-light.png`, `si-officials_offices--1440-light.png`, `si-registration_intensity--1440-light.png`)
- **User sees:** Turnout table State "12", County "031" on every row and "1 elections" in the badge; Parcels summary "County 031", Property Category "? 398,048" (every parcel in one unknown category); Offices "State 22 (Statewide)", "State 34 (Statewide)" for every senator; Intensity select value "COUNTY" (code constant); Lean and Intensity "County Filter" is a free-text box wanting "031"; Schools says "Duval County, FL is 12031" in code style and "0 school(s)".
- **Rule:** UI-GEN (labels are words); no rule: gap for "show names, not FIPS codes". **URLs:** /turnout, /parcels, /officials/offices, /registration/intensity, /registration/lean, /maps/schools.
- **Do:**
  - Goal: users see state and county names (and 1 election, "COUNTY" as "County") wherever a code is shown today; county filters are a select, not typed FIPS.
  - Constraints: keep the code available as a tooltip or secondary text for staff; singular and plural correct.
  - Acceptance: no bare 2-digit state or 3-digit county value in a visible cell on the six URLs above at 1440 and 390.
  - Pointers: `turnout/list`, `parcel/list`, `officials/offices`, `registration/lean`, `registration/intensity`, `mapping/schools`.

### S5 🟡 Elected Offices shows all 611 rows with no pager (shot: `si-officials_offices--1440-light.png`)
- **User sees:** one page with 611 table rows and a 611 badge, no paging, no size control, no filter. Compare `/officials` and `/turnout` (50 per page).
- **Rule:** UI-TBL (paging, page size). **URL:** /officials/offices.
- **Do:**
  - Goal: Offices uses the same paged table as Officials with a page-size select; first screen shows the filters.
  - Constraints: keep the level pill (FEDERAL etc.).
  - Acceptance: at most 50 rows rendered by default; Next and Rows controls present; 390 width shows no clipped columns.
  - Pointers: `officials/offices`, `officials/list` (pager markup).

### S6 🟡 Parcels: summary wall pushes the search and results out of view (shots: `si-parcels--1440-light.png`, `si-parcels--390-light.png`)
- **User sees:** at 1440 the top half of the page is a "Parcel Summary" list of cities and zip codes separated by `|`; the results table starts at the bottom edge of the first screen with black header cells. At 390 the user scrolls about two screens past the summary before reaching "Search Parcels". The page has no `<h1>`.
- **Rule:** UI-FRM-03 (page structure, h1/breadcrumb); no rule: gap for "task first, summary second". **URL:** /parcels.
- **Do:**
  - Goal: search form first, results immediately under it, summary collapsed or as a side panel; the page title is an h1.
  - Constraints: keep the shortcut ("Keys") button; summary stays available.
  - Acceptance: at 390, the search form is visible without scrolling past the summary; the first result row is visible within 2 screens at 1440.
  - Pointers: `parcel/list` (797 lines).

### S7 🟡 Colour used as decoration, not meaning (shots: `si-dashboard--1440-light.png`, `si-maps--1440-light.png`, `si-maps_blockgroups--1440-light.png`)
- **User sees:** the dashboard has seven differently coloured stat tiles (blue, green, cyan, orange, grey, black) with no key; card headers are blue, cyan, yellow, green or black; `/maps` offers four equal actions in blue, green, yellow and cyan buttons; "Open" arrows on Help are blue, grey, green and yellow.
- **Rule:** no rule: gap (colour should carry meaning, such as record-kind or status); UI-COL-01 for the literal colours (543 hex values). **URLs:** /dashboard, /maps, /getting-started.
- **Decide:** (a) one accent for actions and neutral cards, colour only for status; (b) keep the palette and define what each colour means; (c) leave until the Tailwind move. Recommend (a) at the time of UI-TPL-02 so the colours are done once. Default if silent: (c).

### S8 🟡 Tables clip on phones with no cue (shots: `si-officials--390-light.png`, `si-turnout--390-light.png`)
- **User sees:** at 390 the Officials table cuts "State" mid-word and hides County; the Turnout table shows 5 of 8 columns (Registered, Turnout %, Source are off-screen) and the badge row ends in "161 precinc". Nothing hints that the table scrolls sideways. Filters take the first full screen (5 stacked fields on Officials).
- **Rule:** UI-MOB-07; no rule: gap for a phone table strategy. **URLs:** /officials, /turnout, /officials/offices.
- **Do:**
  - Goal: on phones, tables either scroll with a visible edge shadow or collapse to a two-line card per row; badges wrap; filters collapse behind one "Filters" button.
  - Constraints: one shared pattern, not per-page CSS.
  - Acceptance: at 390 no column header is cut mid-word; a user can reach every column; no badge clipped.
  - Pointers: `officials/list`, `turnout/list`, `fragments`.

### S9 🔴 Requesting `/districts` took the app offline, twice
- **What happened:** the first recon requested `/investors` (hung 45 s, no response) and then `/districts`; after that every request to http://kdeyoga:8083 got "connection refused" for about 1 to 5 minutes before the app answered again. A second run requesting `/district/insights` then `/districts` did the same. Only GET requests were sent, one at a time. `/districts` was then left out of the audit. Cause not established (the only common request in both outages is `/districts`; `/investors` hung once). It is also possible this is a restart caused by memory, not by those URLs.
- **Rule:** no rule: gap (operational). **URL:** /districts, /investors. Note for the operator: this audit probably caused two brief restarts of the live app on kdeyoga.
- **Do:**
  - Goal: find out why `/districts` (and slow `/investors`) can take the service down and fix it; a read-only page must not crash the app.
  - Constraints: reproduce on a dev copy, not on kdeyoga.
  - Acceptance: 10 consecutive GETs to `/districts` and `/investors` return 200 or 403 within 10 s each and the app stays up.
  - Pointers: kdeyoga app logs and memory limit around the outage times; `DistrictController`/`districts` template.

### Updates to part 1 findings
- **F2 confirmed and widened (🔴):** the phone menu button covers the first heading on all 19 signed-in pages checked (for example `si-officials--390-light.png`, `si-turnout--390-light.png`, `si-agent--390-light.png`): the first letter or icon of every title is hidden. Top-10 rank 1.
- **F3:** signed-in `/find-my-representatives` is the same page as the public one.
- **F7 confirmed:** the signed-in phone header also hides county and year (`si-dashboard--390-light.png`).
- **F10 observed live:** Filter buttons on `/officials`, `/turnout`, `/parcels` ("Search"), `/registration/lean` ("Update") apply on click, not live (UI-FRS-03).
- **F11 extended:** see "Login and role" (Secure cookie over plain http gives `authorization_request_not_found`).
- **Smaller (🟢):** `/agent` shows empty bordered "You" and "Agent" boxes before any message and a Model label "qwen2.5:7b (default, Ollama unreachable?)"; `/maps/geocode` is a form on a mostly empty page; footer still says "© 2025" on every page; Help card arrows ("Open →") differ in colour per card;
- **Phone touch targets under 44 px** (signed-in, 390, measured by `tools/capture.js`): nearly every link, button and field on every page, for example Parcels 69 of 69, Officials 34 of 34, Lean 187 of 194, Dashboard 19 of 31. Per page in `page-scorecard.tsv` (`small_targets_390`). Also 5 text inputs on Officials use a font under 16 px, which makes iOS Safari zoom on focus.

### What is working (signed-in)
- No horizontal page scroll at 390 on any of the 19 pages (table scroll is inside the table).
- Sidebar, palette hint ("Go to page or action, Ctrl K") and Focused / Complete switch are consistent across pages; the active page is highlighted.
- Help page and the dashboard "What's next" list give a new user a sensible start.
- Intensity page: four-card summary and map load cleanly with the same filters that break Lean.

## Rule check (rules touched; ids from `docs/rules-index.md`)

| Rule | Status |
|---|---|
| UI-TPL-02 | Gap: not started, by design |
| UI-FRS-15, UI-MOB-07 | Broken (F1, F3) |
| UI-MOB-04, UI-MOB-06 | Broken (F2, F7) |
| UI-DET-13 | Broken (F5, F6) |
| UI-DET-06 | Not met (F8) |
| UI-COL-01, UI-TPL-07, UI-TPL-12 | Not met (F9; CDN tags, 199 inline handlers) |
| UI-FRM-01, -03, -09 | Not met on /dashboard |
| UI-GEN-03 | Not met (16 px body) |
| UI-NAV-01 | Met |

Rules checked in the signed-in pass: UI-TBL paging and filter behaviour on `/officials`, `/turnout`, `/parcels`, `/officials/offices` (see S5, S6, F10). Still not checkable at ux-bot's role: voter, analysis and admin pages (403), so UI-DET detail layouts on those are code-only.

## Files

`tools/` (routes.pl, inventory.pl, scorecard.pl, grep-counts.pl, capture.js), `routes-raw.tsv`, `page-inventory.tsv`, `page-scorecard.tsv`, `grep-counts.tsv`, `measurements.tsv`, `shots/`.
