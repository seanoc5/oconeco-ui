# Fresh-look review of OconEco styling — 2026-11-01

**Status: kept as a record (2026-11-21).** Every finding (F1–F8) has been decided; the decisions
live in `oconeco-ui-policy.md` §12 (decision log), `app-palettes.md` and `skill/SKILL.md`, and
§5 below links each one. Workers: implement from the policy and the linked issues, never from this file.

Reviewed: `oconeco-ui` @ 5c7939f, `corpusminder-spring` @ ec48f83 (`tailwind-input.css`,
`tailwind.config.js`), `oconeco-site` @ 437cc98 (`site.css`, `two-col-trial.css`, `products.md`,
`content/apps/*.md`). The site was reviewed from source only (the preview URL wasn't reachable from
the review sandbox), so visual claims about the site need a screenshot check.

## 1. Reframing the goal: one brand, two densities

The project brief asks for two approaches, "information optimized" and "elegant". The repos codify
only the first (this repo's policy is entirely working-app rules). The elegant side exists only
implicitly in `oconeco-site/src/styles/site.css`, and nothing ties the two together.

Proposed structure, three layers:

| Layer | Holds | Shared by |
|---|---|---|
| **Brand basics** | The four logo colours as canonical hex, font families, logo usage, what each colour *means* | Site and every app |
| **Mode** | *Working* (apps: 12.5px tables, 44px header, frame) or *Reading* (site, public forum pages `layouts/public`, briefs, reports: ~68ch measure, serif heads, generous spacing) | By context |
| **Theme** | Frame colour + one accent (+ dark / high-contrast variants) | Per app |

## 2. What's working (keep)

- The policy is above common practice: checkable rules, dated decision log, a CI lint that
  ratchets violations down, tokens from day one, a 4.5:1 contrast floor, URL state, server-side
  prefs.
- Logo → app mapping has a story per colour (ledger green, public-record blue, teal = blue + green
  for SAM, gold = what the miner digs for). Gold highlights on a charcoal frame fit corpusminder.
- The frame rule (§8) and the gold rule (§3) are sound.
- The submodule-over-jar reasoning in `oconeco-ui-lib.md` is sound.
- `site.css` is tokenised, respects reduced motion, and handles tables carefully.

## 3. Findings

### F1 · No canonical brand colours; values have drifted

Sampled from `oconeco-site/public/OconEco.logo.png` (median pixel per hue bucket):
green `#5AAC1F`, blue `#02589F`, teal `#4CBABD`, gold `#FCB806`.

| Colour | Values in use |
|---|---|
| Gold | logo `#FCB806` · site corpusminder card `#FEB603` · tri-band stripe `#F7A21B` |
| Green | logo `#5AAC1F` · app-palettes `#58AC1C` · stripe `#6AB82E` · site fand card `#58AC1C` |
| Blue | logo `#02589F` · app-palettes `#0057A3` · stripe/charcoal accent `#0D5BA6` · corpusminder `--brand` `#0258A4` |
| Site accent | `#1f5b3b` (forest green, not a logo colour) |

Fonts differ too: site = Source Serif 4 + system sans; corpusminder = DM Serif Display + DM Sans.
Token names differ: site `--color-accent`/`--color-text`, apps `--accent`/`--ink`.

**Proposal:** a `brand/` source in this repo (canonical hex for the four logo colours, font
stacks, colour meanings), imported by both the site and `oconeco-ui-lib`.
PoC: a hand-written `brand.css`. Closer to production: one `brand.json` → generated CSS for the
site and a Tailwind preset for the apps.

### F2 · Dark menus lose the logo hue

`app-palettes.md` says "logo colour mixed about 45% with black", but the listed values are darker
than a true 45% mix: blue `#002849` vs a computed `#013057` (from `#02589F`). Civicstrata reads as
near-black navy, and green/teal end up close in value, which weakens "ties back to the logo".

White-text contrast for mixes of the sampled logo colours with black:

| Hue | 30% | 35% | 45% | Listed today |
|---|---|---|---|---|
| Green | `#3F7816` 5.37 | `#3A7014` 5.99 | `#325F11` 7.55 | `#28500D` 9.36 |
| Blue | `#013E6F` 10.94 | `#013967` 11.78 | `#013057` 13.45 | `#002849` 15.00 |
| Teal | `#358284` 4.49 ✗ | `#31797B` 5.06 | `#2A6668` 6.56 | `#235454` 8.51 |
| Gold | `#B08104` 3.51 ✗ | `#A47804` 3.99 ✗ | `#8B6503` 5.30 (olive) | — |

**Options:** (a) ~35% mix (keeps hue, passes 4.5:1 for green/blue/teal); (b) keep dark menus but
show the true logo colour on the active item, a 3–4px edge stripe or the logo plate. Gold stays a
highlight, per the existing rule.

### F3 · Colour meanings are overloaded

Green = fand-app frame, corpusminder "Engage", and `--ok`. Blue = civicstrata frame, "Evidence",
and the charcoal theme's accent. Gold = corpusminder, "Insight", and near `--warn`. corpusminder's
section colours borrow the other apps' identity colours.

**Proposal:** a stated precedence — frame identity › action accent › status › category
(`--ent-*`, section colours) — plus a test that each app's status colours stay distinguishable on
its own tint (a green `ok` badge on fand-app's green page is the obvious failure).

### F4 · Theme sprawl

corpusminder has 13 `data-theme` blocks (light, dark, system fallback, five named, four `cm-*`).
oconeco-ui#7 proposes about ten shared themes on top of per-app defaults. For one keyboard-first
user, every theme multiplies contrast and screenshot checks.

**Proposal:** ship per app: default + dark + high-contrast. Keep the rest in a theme gallery page
(PoC quality, not supported). Revisit #7's "~5 general themes".

### F5 · Decide Tailwind 3 vs 4 before the Bootstrap migrations

corpusminder is on Tailwind `^3.4.17` with plain-hex variables, so opacity modifiers on token
classes (`bg-surface/80`) silently generate nothing (documented in `tailwind-input.css`).
Tailwind 4's CSS-first `@theme` maps directly onto the token approach, and `color-mix()`/oklch
covers tints and opacity. SAMlytics (#448), civicstrata (#599) and spring-search-tempo (#176) are
about to migrate from Bootstrap; moving them to 3.4 first means migrating twice.
**Highest-leverage decision in this review.**

### F6 · Doc drift

- `skill/SKILL.md` "Where each app stands" still says shared components are built in corpusminder
  and names `ui/table`, `ui/field`; the lib now lives here as `oconeco/table` etc.
- oconeco-ui#7 says corpusminder has seven themes; it has eleven named (`cm-honey`,
  `cm-antique-gold`, `cm-navy-amber`, `cm-sand` added).
- `app-palettes.md` theme table says "Five named themes".
- Decision log row order isn't chronological (2026-10-15 "Undo retention" sits after 2026-10-17).

### F7 · Scope: five apps, not four

"One theme per app" — spring-search-tempo (slate/indigo) is also in the policy. Confirm whether it
is in scope for the shared themes.

### F8 · Reading mode is undocumented

Write a short "Reading mode" section (or `docs/reading-mode.md`): body size (site uses 17px),
heading scale (site clamps up to 4rem), 68ch measure, spacing scale (8/16/24/40/64/96px), where it
applies (site, public forum pages, briefs/PDFs, About pages), and what it shares with working mode
(brand colours, link style, colour meanings).

## 4. oconeco-site notes (owner: Radesh, with John on content, per that repo's CLAUDE.md)

- **Bug:** `.hero-video-overlay-title` uses `var(--color-fg)`, which is never defined.
- Literal colours: `.badge-exp` `#a06a12`, contact-form states, input border `#b8b4ab`, fallbacks
  in `tools/*.astro`.
- Accent `#1f5b3b` isn't a logo colour; logo blue `#02589F` (7.2:1 with white) or a darkened logo
  green would connect site and apps.
- `/products/` two-column trial (#228/#229): the paired "How & Why" paragraphs earn the pair; the
  alternating single-left / single-right blocks make the eye zigzag. A main column + narrow rail
  would read better and echo the apps' detail-page layout (§5).
- `products.md` intro paragraph is garbled ("sorts the site by Who you are…") — content fix.

## 5. Proposed sequence and issues to file

Each line is a candidate issue; tick when filed (link it) or rejected (say why).
Status as of 2026-11-21: F1–F8 are all decided (see the policy decision log); what is left is
two site items in 9 and the per-theme screenshots in 8.

1. [x] **Decide F5:** Tailwind 4 for every app, decided 2026-11-05 (policy decision log; `docs/tailwind-4.md`).
2. [x] **Brand basics** (F1): `brand/brand.css`, decided 2026-11-08 (#51). Importing it into the site and apps is a follow-up.
3. [x] **Frame colours** (F2): option (b), logo-colour stripe on the active menu item (#52).
4. [x] **Colour precedence + distinctness test** (F3): policy §3 and `tests/colour/` (#53).
5. [x] **Trim #7's theme set** (F4): three supported themes per app plus two shared experimental ones (ruling 2026-11-08); lib half shipped in #58, app side tracked in #7.
6. [x] **Doc drift fixes** (F6): #50, fixed in #54.
7. [x] **Reading mode doc** (F8): `docs/reading-mode.md` (#35).
8. [ ] **Visual regression**: Playwright screenshots of `/admin/ui-kit` per theme per app. Partly covered by #7's app-side before/after screenshots; no standing per-theme check filed yet.
9. [ ] **oconeco-site issues** (§4): the undefined `--color-fg` and literal colours were fixed (oconeco-site#235, #247); the `/products/` layout trial ran (#228). Still open and unfiled: the accent `#1f5b3b` is not a logo colour, and the `products.md` intro paragraph is garbled.
10. [x] **Confirm F7** scope: five apps; spring-search-tempo has its own palette (decision log 2026-10-15).

— drafted by Claude (claude.ai session, 2026-11-01)
