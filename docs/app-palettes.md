# App colours, themes and shared layout

Decided by Sean 2026-10-15 (sysadmin session, colour-scheme canvas
https://claude.ai/artifact/RSCZoaUxXRPj7doyA2Vik8, private). Discussion continues in
corpusminder: OconEco › IT/Apps › topic "Corpusminder", question 73 on kdeyoga.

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

corpusminder also ships alternative themes for comparison: Navy + gold, Forest + navy, Gold header
and Logo split (corpusminder-spring PR #1356), and four gold/amber CorpusMinder themes, Honey,
Antique gold, Navy + amber and Sand (PR #1785).

**Dark menu, now (decided 2026-10-17):** fand-app, civicstrata and SAMlytics each get a dark
left menu in their own colour, like corpusminder's charcoal menu, with white menu text. Start
from the logo colour mixed about 45% with black: green `#28500D`, blue `#002849`, teal
`#235454` (logo colours: green `#58AC1C`, blue `#0057A3`, teal `#4DBABB`). The active item is a
lighter shade of the same colour. Menu text must reach 4.5:1 contrast. SAMlytics and civicstrata
do this now on Bootstrap, through one CSS variable that the move to Tailwind 4 keeps, instead of
waiting for that move.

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
