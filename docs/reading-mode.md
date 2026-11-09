# Reading mode

Reading mode is the "elegant" half of the OconEco style guide: how public, long-form pages look and read. [Working mode](oconeco-ui-policy.md) (dense, keyboard-first, 12.5px tables, 44px header) covers the signed-in apps. Until now Reading mode existed only implicitly in the oconeco.com stylesheet; this file writes it down. Closes the finding F8 ("Reading mode is undocumented") of the fresh-look review (PR #9, `docs/proposals/2026-11-01-fresh-look-review.md` on branch `review/2026-11-01-fresh-look`).

**Source of every value.** Read from `seanoc5/oconeco-site` at commit `437cc9821a05909c8b12b982500d2077535742c1` (main on 2026-11-08), fetched with `gh api`. Citations are `file:line` at that commit: `site.css` is `src/styles/site.css`, `SiteLayout` is `src/layouts/SiteLayout.astro`, `two-col` is `src/styles/two-col-trial.css`. Line numbers drift; if a value looks wrong, re-read the file at HEAD and update this doc. Pixel figures assume the browser default 16px root, because the site sets sizes in `rem` (`site.css:36` and the scale below), so they follow the reader's browser setting.

## 1 · Type

| Thing | Value | Source |
|---|---|---|
| Body size | `1.0625rem` = **17px** | `site.css:36` |
| Body line height | 1.6 | `site.css:35` |
| Body font | system sans: `-apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", system-ui, sans-serif` | `site.css:16`, `:32` |
| Heading ("display") font | Source Serif 4, then Source Serif Pro, Georgia, Iowan Old Style, serif | `site.css:15` |
| How the serif loads | Google Fonts, Source Serif 4, optical size 8..60, weights 400 and 600, italic 400 | `SiteLayout:142` |
| Mono | `ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace` | `site.css:17` |
| Heading weight | 600 for h1, h2, h3 | `site.css:162`, `:169`, `:175` |

### Heading scale

| Level | Size | Line height | Source |
|---|---|---|---|
| Home hero h1 (largest) | `clamp(2.5rem, 5vw, 4rem)` = 40px up to **64px** | 1.05 | `site.css:123-124` |
| Home lead h1 (overrides the hero when `.landing-lead`) | `clamp(2rem, 4.2vw, 3.25rem)` = 32 to 52px, capped at 22ch wide | (inherits 1.05) | `site.css:278-279` |
| Page h1 | `clamp(2rem, 4vw, 2.75rem)` = 32 to 44px | 1.15 | `site.css:158-159` |
| h2 | `1.5rem` = 24px | 1.25 | `site.css:166-167` |
| h3 | `1.2rem` = 19.2px | (inherits 1.6) | `site.css:172` |

The 4rem in the issue text is the home hero only. A normal content page tops out at 2.75rem. Headings use the serif; body, nav and tables use the sans.

### Supporting sizes

| Thing | Value | Source |
|---|---|---|
| Lede (home) | `clamp(1.1rem, 1.8vw, 1.4rem)`, serif, line height 1.45 | `site.css:283-284` |
| Body lede | `clamp(1.1rem, 1.8vw, 1.35rem)`, serif, line height 1.5 | `site.css:299-300` |
| Hero tagline | `clamp(1.25rem, 2.2vw, 1.75rem)`, serif italic, muted | `site.css:131-134` |
| Section subtitle | `1.02rem`, italic, muted | `site.css:191-193` |
| Kicker (small label above a heading) | `0.78rem`, uppercase, 0.12em tracking, weight 700, accent | `site.css:290-294` |
| Content table text | `0.97rem` | `site.css:234` |
| Nav | `0.95rem` | `site.css:96` |
| Footer | `0.9rem` | `site.css:510` |
| Badge | `0.68rem`, uppercase, weight 700 | `site.css:363-366` |

## 2 · Measure (line length) and widths

| Thing | Value | Source |
|---|---|---|
| **Reading measure** | `--max-content: 68ch` | `site.css:11` |
| Where it applies | `.site-main` (every content page), and the home lead | `site.css:152`, `:275` |
| Wide container (header, footer, hero, two-column pages) | `--max-wide: 76rem` = 1216px | `site.css:12`, `:57`, `:513` |
| Tables break out of the measure up to | `--max-table: 60rem` = 960px | `site.css:13`, `:227` |
| Narrower caps inside the column | subtitle 60ch, home lede 60ch, headline-stat text 50ch, hero tagline 32ch | `site.css:195`, `:286`, `:451`, `:136` |

Two-column pages are an opt-in trial (`layout: "two-col"`): at 64rem and wider the page widens to `--max-wide`, and anything in a full-width row still caps headings and paragraphs at 68ch so only tables and preformatted text use the extra width (`two-col:34-37`, `:55-57`). Below 64rem every page is one column.

## 3 · Spacing scale

The site has one six-step scale, defined once (`site.css:19-24`):

| Token | rem | px |
|---|---|---|
| `--space-1` | 0.5 | **8** |
| `--space-2` | 1 | **16** |
| `--space-3` | 1.5 | **24** |
| `--space-4` | 2.5 | **40** |
| `--space-5` | 4 | **64** |
| `--space-6` | 6 | **96** |

How the steps are used on a content page:

| Place | Spacing | Source |
|---|---|---|
| Page padding | top 64, sides 24, bottom 96 (top 40 on a page with a hero) | `site.css:154`, `:204` |
| Paragraph gap | 16 below | `site.css:177` |
| List item gap | 8 | `site.css:180` |
| h1 | 24 below | `site.css:161` |
| h2 | 64 above, 16 below | `site.css:168` |
| h3 | 40 above, 8 below | `site.css:174` |
| Horizontal rule | 40 above and below | `site.css:200` |
| Card and panel padding | 16 by 24 (cards), 24 (story and contact panels) | `site.css:314`, `:339`, `:525` |
| Gap between cards | 16 (story), 24 (pathway) | `site.css:310`, `:461` |

**Not everything is on the scale.** Table cells use `0.55rem 0.9rem` (`site.css:240`), the ledger `0.5rem 0.75rem` (`site.css:656`), form inputs `0.55rem 0.7rem` (`site.css:553`). Treat those as component-internal; new page-level spacing should take a scale step.

## 4 · Where Reading mode applies

"Today" is what the code does now, checked in the files named. Only the site conforms.

| Surface | Should read as | Today |
|---|---|---|
| oconeco.com content pages, including the About pages (`about.md`, `about/founders.md`, `about/team.md`, `about/why.md`) | Reading mode | **Conforms.** Every page goes through `[...slug].astro` into `SiteLayout`'s `.site-main` (`[...slug].astro:3`, `:44`; `SiteLayout:192`). |
| Public forum pages in corpusminder-spring (`templates/layouts/public.html`, used by `public-forum-detail.html` and `public-question-detail.html`) | Reading mode | **Does not conform.** It is the app's Tailwind kit with a `max-w-7xl` (80rem) main, `py-4` padding and `font-sans` body (`layouts/public.html:23`, `:32`); only the brand link uses the display font (`:26`). No 68ch measure. |
| Briefs and PDFs, for example the fand-app country brief (`templates/brief/country-brief.html`) | Reading mode, in print units | **Does not conform.** A4 page, `sans-serif` at 10pt, h1 20pt, h2 13pt, page width 190mm (`country-brief.html:11-15`). Its text colour `#1a1a1a` is the same as the site's (`:12`). It is rendered by openhtmltopdf, so any change must stay XML-valid (`:3-4`). |

Fixing the two non-conforming rows is a template change and out of scope here. What a print scale should be (pt and mm equivalents of 17px, 68ch and the spacing steps) is not decided; see the Decision in the PR for this doc.

## 5 · What Reading mode shares with Working mode

Both modes are one family. These carry over unchanged.

**Brand colours.** The site's palette (`site.css:2-9`):

| Token | Value | Role |
|---|---|---|
| `--color-text` | `#1a1a1a` | body text |
| `--color-muted` | `#5c5c5c` | secondary text |
| `--color-bg` | `#ffffff` | page |
| `--color-soft` | `#f6f4ef` | tinted bands, table headers, footer |
| `--color-zebra` | `#fbfaf7` | even table rows |
| `--color-rule` | `#e8e4dc` | borders and rules |
| `--color-accent` | `#1f5b3b` | links, active nav, kicker, focus ring, primary button |
| `--color-accent-deep` | `#143d27` | link hover, headings of cards, current nav text |

Working mode defines the same ideas as theme tokens (`--surface`, `--ink`, `--line`, `--accent`, `--ok/--warn/--bad`; policy section 3). Rule for both: one accent, applied to links, focus and primary actions, and never hard-coded in a template. The site's accent (a deep green) is *not* the logo green (`#58AC1C`) listed in `app-palettes.md`; the brand colours are now settled in `brand/brand.css` (F1, oconeco-ui#51).

**Link style.** Accent colour, underlined (1px, 2px offset); on hover the deep accent and a 2px underline (`site.css:48-49`). Navigation and call-to-action links drop the underline in favour of the accent colour and a bottom border (`site.css:98-101`, `:142-147`). This matches Working mode's rule: underline in running text, accent colour without underline in nav and tables, underline on hover or focus (policy section 5, "Links").

**Colour meanings.** Accent green means "this is the live thing": link, current page, focus, primary action, and the production badge (`site.css:108`, `:566`, `:576`, `:373`). Amber `#a06a12` marks experimental (`site.css:374`). Success is a pale green panel `#e8f3ec` with `#b6dcc1` border; error is a pale red `#fceaea` with `#e8b4b4` border (`site.css:598-599`, `:602-603`). These are the same warn/ok/bad roles as Working mode. Never use status colour for decoration (policy P3).

**What does not carry over.** Density, the type scale (11 to 20px, nothing larger), the 44px frame and the tinted-never-white main area are Working-mode rules. Reading mode keeps pages white with soft tinted bands, and has no dark mode today (no `prefers-color-scheme` or theme block in `site.css`).

## 6 · Known gaps in the source (not fixed here)

- `site.css:418` reads `var(--color-fg)`, which is never defined, so the hero-video title has no explicit colour. It should probably be `--color-text`.
- The site is light-only; Working mode's tokens and `data-theme` are not used (see above).
- The page-level values are consistent, but a few component paddings are off the 8/16/24/40/64/96 scale (section 3).
