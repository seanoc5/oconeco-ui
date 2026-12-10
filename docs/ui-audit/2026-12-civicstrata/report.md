# civicstrata UI/UX audit, 2026-12

Audited: app code `seanoc5/civicstrata` at 8246f9a; live build at http://kdeyoga:8083 (older than HEAD, see Method). Read-only: no app code changed, only GET requests made.

## Bottom line

**The audit is partial: code and inventory are complete, but only 8 public pages were screenshotted, not the 15 asked for.** The `ux-bot` account signs in at Keycloak but civicstrata then refuses it (`idp_email_unverified`: its Keycloak email is not verified), so no logged-in page could be viewed. Logged-in findings below come from code and are labelled "code only".

What the audit found:

- civicstrata uses none of the shared library content fragments: 0 of 121 full pages use `oconeco/table`, `panel`, `field` or `button`. Only the theme picker (profile page) is used. This is expected until the Tailwind 4 move (UI-TPL-02), so it is a Decide, not a defect.
- The visible breakage is on the public pages, including the headline "Find My Representatives" task on a phone.
- 473 GET routes: 137 return a full page, 98 are htmx fragments only (a route can be both), 200 are API, 36 redirect.

### Top 10 findings

| # | Sev | Finding | Kind |
|---|---|---|---|
| F1 | 🔴 | Register form labels break mid-word ("Userna/me*") because the shared form row gives labels 2 of 12 columns; the same row is used on 5 pages | Do |
| F2 | 🔴 | On phones the fixed menu button covers the first heading on the page | Do |
| F3 | 🔴 | On phones the address box on Find My Representatives shrinks to about 90 px (shows only "Enter") | Do |
| F4 | 🔴 | The audit bot cannot sign in: Keycloak email unverified, so civicstrata rejects it | Decide |
| F5 | 🟡 | Missing parameter returns raw JSON naming the controller and method, with no page chrome (`/verify-email`) | Do |
| F6 | 🟡 | `/error` shows "999 - None" with an alert reading "None" | Do |
| F7 | 🟡 | Phone header hides county and year selectors, so county cannot be changed on a phone | Decide |
| F8 | 🟡 | 111 native `alert()` and 32 `confirm(` calls in 28 and 13 templates instead of inline messages and the shared confirm pattern | Do |
| F9 | 🟡 | 56 templates carry their own `<style>` block and 543 literal hex colours; 414 inline `style=` attributes | Decide |
| F10 | 🟡 | Whole-app move to shared components: 714 hand-built cards, 168 raw tables, 21 filter forms with a submit button | Decide |

Also noted: the repo's screenshot tool login fails for any app whose `/` is public (F11, tooling, Do).

## Coverage

| Item | Result |
|---|---|
| Routes extracted | 473 GET (235 page or fragment view, 200 api, 36 redirect, 2 unknown) |
| Full-page templates inventoried | 121 pages, 25 fragments |
| Pages using shared lib content fragments | 0 (1 uses `oconeco/theme-picker`) |
| Pages screenshotted | 8 public pages x 2 widths x 2 schemes = 32 PNGs |
| Logged-in pages screenshotted | 0 (see F4) |
| Dark mode | Inconclusive: live build is older than HEAD and has no theme CSS, so light and dark captures are byte-identical |

Screenshots are in `shots/` named `<slug>--<width>-<scheme>.png`; phone shots are downsized to 585 px wide (390 CSS px at 1.5x). Measurements per capture are in `measurements.tsv`.

## Method and caveats

- **Live build is stale.** Served HTML has no `data-theme`, no `/oconeco/js` and no tailwind link, and `/css/tailwind.css` returns 404. Visual findings describe the live build; code findings describe 8246f9a.
- **Login.** The repo's `tests/screens/ux-shots.js` logs in by visiting `/`, which redirects to the public dashboard, so Keycloak is never reached and the saved session is empty (F11). `tools/capture.js` logs in from `/profile` instead. Keycloak then succeeds, and civicstrata sends the user to `/login/sso-error?code=idp_email_unverified` (check at `base/security/CustomOidcUserService.kt`).
- **Cookie.** The SESSION cookie is `Secure`, so Chrome drops it over plain http. Capture launches Chrome with `--unsafely-treat-insecure-origin-as-secure` for the LAN URL. This is a test-browser flag; nothing on the server was bypassed. The public URL is behind Cloudflare Access and was not used.
- **Dark** was simulated by setting `data-theme=night` in the page only (nothing saved).
- Extraction is by regex (`tools/*.pl`): some routes in multi-class files may be missed (550 `@GetMapping` occurrences vs 473 routes extracted).
- Per-page counts include the page template and the app fragments it includes, not the layout.
- Even with sign-in fixed, a low-privilege bot sees only EXPLORER and USER pages; /analysis, /voters, /canvass and most /admin need POWER_USER or ADMIN.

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

### F4 🔴 Audit account cannot sign in (no screenshot: `login_sso-error_code_idp_email_unverified--*.png` shows the refusal)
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

Rules not checkable without a signed-in session: UI-TBL-* sorting, paging and column behaviour on list pages, UI-DET detail layout. A follow-up after F4 should cover them.

## Files

`tools/` (routes.pl, inventory.pl, scorecard.pl, grep-counts.pl, capture.js), `routes-raw.tsv`, `page-inventory.tsv`, `page-scorecard.tsv`, `grep-counts.tsv`, `measurements.tsv`, `shots/`.
