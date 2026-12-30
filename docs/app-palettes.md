# App colours, themes and shared layout

Decided by Sean 2026-10-15 (sysadmin session, colour-scheme canvas
https://claude.ai/artifact/RSCZoaUxXRPj7doyA2Vik8, private). Discussion continues in
corpusminder: OconEco › IT/Apps › topic "Corpusminder", question 73 on kdeyoga.

## The official brand values

`brand/brand.css` (next to `docs/`) is the one source for the four logo colours and the font stacks. Every other copy in this repo or in an app is a drifted copy and gets replaced. Source: median pixel per hue of `oconeco-site/public/OconEco.logo.png`; no vector logo was reachable, so if one exists its fill values win (oconeco-ui#51, PR #9 finding F1; Sean ruled 2026-11-08: use the values closest to the logo).

| Token | Official | Replaces (seen in) |
|---|---|---|
| `--brand-green` | `#5AAC1F` | `#58AC1C` (this file, site fand card), `#6AB82E` (corpusminder tri-band stripe) |
| `--brand-blue` | `#02589F` | `#0057A3` (this file), `#0D5BA6` (stripe), `#0D5AA4` (charcoal accent), `#0258A4` (corpusminder `--brand`) |
| `--brand-teal` | `#4CBABD` | `#4DBABB` (this file) |
| `--brand-gold` | `#FCB806` | `#FEB603` (site corpusminder card), `#F7A21B` (tri-band stripe) |

Site token names, for the mapping when the site imports the file: the site's `--color-accent` and `--color-text` correspond to the apps' `--accent` and `--ink`. The site accent `#1f5b3b` (forest green) is not a logo colour and stays a theme accent, not a brand colour. Apps keep `--brand-*` plus their `--accent`/`--ink` family.

Dark menu starting colours below (`#28500D`, `#002849`, `#235454`) were mixed from the old values; recompute from the official ones when the menus are next touched (they change by a shade at most). No app's rendered colours change in this step.

Fonts: site = Source Serif 4 + system sans; corpusminder = DM Serif Display + DM Sans. Both stacks are in `brand/brand.css`; no app switches yet.

## Layout every app shares

- A **coloured left menu**, medium to dark in the app's colour family.
- A **lightly tinted main area** in the same family, never plain white.
- The **omnibar top-centre** in a **44px header** (policy sections 7 and 8; confirmed 2026-10-15 over the mockups' 52px: boldness comes from colour, not height).
- The **Focused / Complete** menu toggle (corpusminder epic #879).
- Bold enough to show hierarchy: visible borders, tinted table header bands, controls that
  look like controls. Not "airy". (Sean: the current corpusminder look is "too white".)
- Colours only through theme tokens (policy section 3); a theme is a `[data-theme]` block.

## Base colour per app

The logo's colour families are green, blue, gold and teal. spring-search-tempo, the fifth app, takes a neutral slate/indigo outside them.

| App | Base colour | Why | Priority (Sean's value estimate) |
|---|---|---|---|
| corpusminder | **Charcoal + tri-band** (default theme): charcoal menu, the logo's green/blue/gold stripe under the header, sections colour-coded Engage = green, Evidence = blue, Insight = gold | The most valuable app carries all three strong logo colours | 50–70% |
| fand-app | **Green**: dark green menu, light green content | Money, wealth accounting; green is the ledger colour (green-ruled ledger paper) | ~20% |
| civicstrata | **Blue** | "Cold hard facts" (census indicators); blue is the usual colour of government, maps and public records | remainder |
| SAMlytics | **Teal**: dark teal menu (dark grey until 2026-10-17) | Teal is blue + green: SAM is federal award data, government (civicstrata blue) mixed with money (fand-app green). Softer than gold; frees gold for corpusminder | remainder |
| spring-search-tempo | **Slate / indigo**: dark slate menu, faint indigo-tinted content, indigo accent | Neutral "tool" look for a developer-facing search app; can't be mistaken for the four logo-colour apps | remainder |

**Themes live in one place: `oconeco-ui-lib`** (`themes.css` + `OconEcoThemes`; oconeco-ui#7, table in `oconeco-ui-lib.md` "Themes"). Ruling 2026-11-08: each app supports three themes (its default, Night, High contrast) plus two shared experimental ones (Honey gold, Paper). The paragraph below is the history of corpusminder's old per-app themes, which the lib replaces.

corpusminder also shipped alternative themes for comparison: Navy + gold, Forest + navy, Gold header
and Logo split (corpusminder-spring PR #1356), and four gold/amber CorpusMinder themes, Honey,
Antique gold, Navy + amber and Sand (PR #1785).

**Dark menu, now (decided 2026-10-17):** fand-app, civicstrata and SAMlytics each get a dark
left menu in their own colour, like corpusminder's charcoal menu, with white menu text. Start
from the logo colour mixed about 45% with black: green `#28500D`, blue `#002849`, teal
`#235454` (logo colours: green `#5AAC1F`, blue `#02589F`, teal `#4CBABD`, per `brand/brand.css`). The active item is a
lighter shade of the same colour. Menu text must reach 4.5:1 contrast. SAMlytics and civicstrata
do this now on Bootstrap, through one CSS variable that the move to Tailwind 4 keeps, instead of
waiting for that move.

**Active-item stripe (decided 2026-11-08, PR #9 finding F2, option b):** the menu background
stays as listed above. The active item also gets a 4px left-edge stripe in the app's true logo
colour, so the real brand colour is visible without lightening the menu. Set the token
`--menu-active-edge` once per app; the shared rule is `oconeco-ui-lib`'s
`static/oconeco/css/menu-active-edge.css` (inset shadow on `.oc-menu-item[aria-current="page"]`
or `.active`, no text shift; transparent while the token is unset). The stripe is a non-text
decoration, so it has no text-contrast requirement; the active item's text still needs 4.5:1.
No shared menu fragment exists yet (the chrome extraction is still to come), so each app marks
its current item with `aria-current="page"` and adds the `oc-menu-item` class.

| App | `--menu-active-edge` | Stripe vs menu background |
|---|---|---|
| fand-app (green) | `#5AAC1F` | 3.3:1 |
| civicstrata (blue) | `#02589F` | 2.1:1 (weakest; the stripe is visible mainly beside the lighter active-item background) |
| SAMlytics (teal) | `#4CBABD` | 3.7:1 |
| corpusminder, spring-search-tempo | not set | corpusminder's charcoal menu keeps its tri-band; slate has no logo colour |

Gold stays a highlight only, never a stripe. These hex values are the `brand/brand.css` logo
colours (`--brand-green`, `--brand-blue`, `--brand-teal`), the same ones quoted above, so there
is one set of logo hexes. An app that imports `brand/brand.css` sets the token as
`--menu-active-edge: var(--brand-green);` (blue, teal likewise); an app that does not yet uses
the hex in the table.

Where one colour must stand for corpusminder (the oconeco.com Tools cards), use **gold**: what a
miner digs for, and the Insight colour inside the app. Reaffirmed 2026-10-16 after a
FAND-blue / civicstrata-green swap was considered and declined.

## Theme support per app (updated 2026-10-15; #1339 is corpusminder-spring's epic)

| App | Today | Needed |
|---|---|---|
| corpusminder | Light, dark, system; choice saved server-side. Nine named themes, Charcoal default: five from PR #1356 (Charcoal, Navy + gold, Forest + navy, Gold header, Logo split) and four gold/amber from PR #1785 (Honey, Antique gold, Navy + amber, Sand). | Tokenise the leftover literal colours listed in #1356. |
| fand-app | Themes (daisyUI), choice saved only in the browser | Save the choice server-side; add the green theme as default. fand-app#1651. |
| SAMlytics | Light/dark toggle, saved only in the browser | Teal theme, server-side choice. Part of its move to Tailwind 4 (#1339). SAMlytics#448 (blocked). |
| civicstrata | None | Blue theme, server-side choice. Part of its move to Tailwind 4 (#1339). civicstrata#599 (blocked). |
| spring-search-tempo | None (Bootstrap via webjars) | Slate/indigo theme, server-side choice. Part of its move to Tailwind 4 (spring-search-tempo#176). spring-search-tempo#178 (blocked). |

The "Today" column is the state at 2026-10-15. Each row's "Needed" now means: switch to the lib's shared themes (oconeco-ui#7) with the app's default from the table above, and save the chosen id in the app's own `user_settings`.
