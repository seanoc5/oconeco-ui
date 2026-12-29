# Mobile-safe baseline

Decided 2026-11-28 (oconeco-ui#74, part of the mobile epic #73). This is the *how* for policy P1
("Other pages only need to not break on a phone"): the eight rules live in the policy
(section 2, P1 "Mobile-safe baseline"); this file holds the drawer pattern for Tailwind and
Bootstrap, the automated check, and the manual checklist for what the check cannot see.

Phones and tablets are not the workspace (P1 stands). The baseline only says a page is *usable*
at 390px and 768px wide: it loads, nothing is cut off, the menu is reachable, the table scrolls.

## What is automated, what is manual

| Rule | Automated by `tests/mobile` | Manual checklist item |
|---|---|---|
| 1 Viewport meta | yes (present, `width=device-width`, no zoom lock) | none |
| 2 No page-level sideways scroll | yes (`scrollWidth <= innerWidth`, names the widest elements) | none |
| 3 Drawer nav | yes (closed on load; toggle opens; Esc closes; backdrop tap closes; following a link closes) | Ctrl-K palette opens full-width |
| 4 Tables scroll inside a wrapper, sticky first column | partly (rule 2 catches a table that widens the page) | first column stays put while scrolling |
| 5 Touch | yes (toggle and sidebar links >= 44x44 under `pointer: coarse`) | no hover-only action: find row-hover buttons and tippy-only info, give each a tap path |
| 6 Forms | yes (inputs >= 16px) | multi-column forms collapse to one column below `md` |
| 7 Dialogs fit `100dvh` | no | open each dialog at 390x844; it scrolls inside, nothing is off-screen |
| 8 Detail panel stacks or becomes a sheet below `lg` | no | open a detail page at 768x1024 |

## The check (`tests/mobile`)

A Playwright spec that loads each listed URL at **390x844** and **768x1024** in a touch context
(`hasTouch`, `isMobile`, so `pointer: coarse` matches), takes a full-page screenshot, and runs the
rule checks in `baseline.js`. A failure names the rule and the element:

```
rule 2: page scrolls sideways by 510px; widest: table (right edge 900px), ...
rule 3: Esc did not close the drawer
rule 5: nav toggle 24x24px (need 44x44): #nav-toggle[0]
```

**Use it in an app.** Copy `tests/mobile/` into the app (it needs only Node and Chrome), then:

1. `cp mobile.config.example.json mobile.config.json`; set `baseURL`, the four `nav` selectors
   (`toggle`, `sidebar`, `backdrop`, `links`) and the page list. Start with the app's ten busiest
   pages. `storageState` is a Playwright login state file for apps behind a login
   (`npx playwright codegen --save-storage=auth.json <url>`); keep it out of git.
2. Start the app, then `npm ci && npx playwright test mobile-baseline.spec.js`.
3. In CI, run it after the app is up and upload `test-results/` as an artifact so the screenshots
   are one click away:

```yaml
      - run: npx playwright test mobile-baseline.spec.js
        working-directory: tests/mobile
      - uses: actions/upload-artifact@v4
        if: always()
        with: { name: mobile-screenshots, path: tests/mobile/test-results }
```

A page that legitimately cannot meet a rule is listed as `{ "path": "/x", "skip": [2] }`; say why
in the PR. `npx playwright test selftest.spec.js` runs the checker against `fixtures/good.html`
(must pass) and `fixtures/bad.html` (must be reported for rules 1, 2, 3, 5, 6); this repo's CI
runs it so the check cannot quietly stop catching things.

**Header pinning check (oconeco-ui#197, opt-in).** An app that has adopted the header pinning variants (`oconeco-ui-lib.md`, "Header pinning") sets `"headerPin": true` in `mobile.config.json`. For each page that can scroll 650px it then sets `<html data-header>` to `always`, `scroll` and `large` in turn, scrolls down 600px and back up 50px, and checks where the `[data-site-header]` element is (violations start `header-pin:`, not `rule N:`; it is not one of the eight rules). Below `lg`: `always` stays pinned; `scroll` and `large` are out of view after 600px down and back at the top, with the nav toggle on screen, after 50px up. Waive it for one page with `"skip": ["header-pin"]`. `selftest.spec.js` runs it against `fixtures/header-good.html` (passes) and `fixtures/header-bad.html` (reported).

## Drawer pattern (rule 3)

Below `lg` (1024px) the left sidebar is off-canvas. The same four parts in both CSS families:
a **toggle** in the header, the **sidebar** (the existing nav, unchanged markup), a **backdrop**,
and a few lines of script. Behaviour: the toggle opens it; Esc, a backdrop tap, and following a
link close it; focus moves into the drawer on open and back to the toggle on close; `aria-expanded`
on the toggle. At `lg` and up nothing changes: the sidebar is the static column it is today, the
toggle and backdrop are hidden.

The ids `nav-toggle`, `sidebar`, `nav-backdrop` are what `mobile.config.json` points at; use them.

### Tailwind 4 (corpusminder, fand-app, and the Bootstrap apps after their move)

```html
<header class="h-11 flex items-center ...">
  <button id="nav-toggle" type="button" aria-controls="sidebar" aria-expanded="false" aria-label="Menu"
          class="lg:hidden min-w-11 min-h-11 inline-flex items-center justify-center">
    <svg ...>≡</svg>
  </button>
  ...
</header>

<div id="nav-backdrop" class="fixed inset-0 z-30 bg-black/40 hidden lg:hidden" aria-hidden="true"></div>

<nav id="sidebar" aria-label="Main"
     class="fixed inset-y-0 left-0 z-40 w-64 -translate-x-full transition-transform
            data-[open=true]:translate-x-0
            lg:static lg:z-auto lg:translate-x-0 lg:transition-none ...existing frame classes...">
  <a class="block py-1 pointer-coarse:py-3 ..." href="/documents">Documents</a>
</nav>
```

`pointer-coarse:` (Tailwind 4.1+) is the variant for `@media (pointer: coarse)`: the extra padding applies
on touch devices only, so desktop density (P2) is unchanged. Hit area >= 44px is `min-h-11`
(11 x 4px) or padding that adds up to it.

### Bootstrap 5 (SAMlytics, civicstrata, spring-search-tempo until their Tailwind move)

Bootstrap's own offcanvas gives the backdrop, Esc, focus handling and scroll lock; use it instead
of the script below. `offcanvas-lg` makes the sidebar a drawer below `lg` and static above it:

```html
<button id="nav-toggle" type="button" class="btn d-lg-none" style="min-width:44px;min-height:44px"
        data-bs-toggle="offcanvas" data-bs-target="#sidebar" aria-controls="sidebar" aria-label="Menu">&#9776;</button>

<nav id="sidebar" class="offcanvas-lg offcanvas-start" tabindex="-1" aria-label="Main">
  <div class="offcanvas-body"> ...existing menu... </div>
</nav>
```

Bootstrap creates its own `.offcanvas-backdrop` element; set `"backdrop": ".offcanvas-backdrop"` in
`mobile.config.json`. Close after navigating: Bootstrap does not do this for ordinary links, so add
`sidebar.addEventListener('click', e => { if (e.target.closest('a')) bootstrap.Offcanvas.getInstance(sidebar)?.hide() })`.
Touch targets: `@media (pointer: coarse) { #sidebar .nav-link { min-height: 44px } }`.

### The script (Tailwind version)

Put it in the shared layout once (or in the lib's JS when the first app adopts it). Ctrl-K is
unaffected: it is registered through `keymap.js` (section 8) and opens the omnibar, which must be
full-width below `md` (a manual-checklist item for rule 3).

```js
(() => {
  const sb = document.getElementById('sidebar'), bd = document.getElementById('nav-backdrop'),
        t = document.getElementById('nav-toggle');
  if (!sb || !t) return;
  const set = (open) => {
    sb.dataset.open = open; bd.classList.toggle('hidden', !open);
    t.setAttribute('aria-expanded', open);
    if (open) sb.querySelector('a')?.focus(); else if (sb.contains(document.activeElement)) t.focus();
  };
  t.addEventListener('click', () => set(sb.dataset.open !== 'true'));
  bd.addEventListener('click', () => set(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sb.dataset.open === 'true') set(false); });
  sb.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  // Rotating a phone past lg must not leave the drawer "open" state behind.
  matchMedia('(min-width: 1024px)').addEventListener('change', (m) => { if (m.matches) set(false); });
})();
```

HTMX note: apps that navigate with `hx-boost` swap `<main>` only, so the sidebar survives and the
"close after navigating" click handler above is the right hook (not `DOMContentLoaded`).

## Other rules, short recipes

- **Table wrapper (rule 4):** `<div class="overflow-x-auto">` around the table; first column
  `sticky left-0 bg-surface` (use a token background so cells do not show through). `oconeco/table`
  gets this wrapper when the first app adopts the baseline; until then wrap it in the page.
- **Forms (rule 6):** `text-base md:text-sm` on inputs gives 16px on phones and keeps the dense
  `text-sm` size on desktop (at least 14px; policy section 3 type scale). Multi-column grids: `grid-cols-1 md:grid-cols-2`.
- **Dialogs (rule 7):** `max-h-[100dvh] overflow-y-auto` on the dialog body.
- **Detail panel (rule 8):** the three-region layout is `flex-col lg:flex-row`; the right panel is
  `order-last` below `lg`, so it stacks under the main content.
- **Hover-only actions (rule 5):** a row-hover button needs a row menu (`...`) or a tap-to-expand
  row; a tippy-only tooltip needs the same text reachable on tap.
