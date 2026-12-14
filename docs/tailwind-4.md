# Tailwind CSS 4: the OconEco standard

Decided by Sean 2026-11-05 (policy §12). Every OconEco app's CSS is **Tailwind CSS v4**. This file
is the how; the policy and the skill carry the rules.

## Where each app stands

| App | Today | Path to v4 |
|---|---|---|
| SAMlytics, civicstrata, spring-search-tempo | Bootstrap 5 | Migrate **straight to v4** (SAMlytics#448, civicstrata#599, spring-search-tempo#176). Never land on v3 first. |
| corpusminder | Tailwind `^3.4.17`, `tailwind.config.js`, tokens in `tailwind-input.css` | Upgrade in place (codemod + visual check). Goes first because the lib's Tailwind source moves with it. |
| fand-app | Tailwind + daisyUI | Upgrade to v4 + daisyUI 5 (daisyUI 5 is the v4 line, loaded with `@plugin "daisyui"`). |
| oconeco-ui-lib | Templates only; no CSS build of its own yet | Its templates must use only class names that exist in v4 (see "Renames"). The shared theme CSS (oconeco-ui#7) ships as a plain CSS file that apps `@import`. |

**Browser floor:** v4 targets Safari 16.4+, Chrome 111+ and Firefox 128+ (it relies on
`@property` and `color-mix()`). That's fine for OconEco's desktop power-user audience (policy P1).

## Why v4 fits OconEco

- **Config lives in CSS (`@theme`).** The token approach (policy §3) becomes the framework's own
  model, with no JS `tailwind.config.js` mapping the tokens a second time.
- **Opacity modifiers work on tokens.** v3 needed `rgb(var(--x) / <alpha-value>)` triplets, so
  `bg-surface/80` silently generated nothing (corpusminder's `tailwind-input.css` documents this
  gotcha). v4 builds modifiers with `color-mix()`, so plain hex or oklch variables work.
- **The shared theme is a CSS file, not a JS preset.** oconeco-ui#7's `themes.css` is imported
  the same way by every app.
- **Literal colours can be removed from the build.** `--color-*: initial` deletes the default
  palette, so `bg-white` and `text-gray-700` stop compiling (see "Palette lock" below).

## The entry stylesheet (target shape)

One file per app, e.g. `src/main/resources/static/css/tailwind-input.css`. Paths are relative to
that file. `src/main/resources/static/css/` is five levels below the repo root, which is where the
submodule sits.

```css
@import "tailwindcss";
/* Shared OconEco themes (oconeco-ui#7): every [data-theme] block plus the @theme inline token
   mapping below, so the app does not repeat that mapping. Import it after tailwindcss and before
   the app's own CSS. */
@import "../../../../../oconeco-ui/oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css";

/* Scan the lib's templates and JS (replaces the v3 `content` glob). Explicit so the lib is
   scanned whatever directory the CLI runs from and whatever .gitignore says; automatic
   detection skips .gitignore'd paths. */
@source "../../../../../oconeco-ui/oconeco-ui-lib/src/main/resources";

/* Semantic tokens -> utilities. themes.css already ships this mapping for the shared tokens; an
   app adds only its own extra tokens here (e.g. corpusminder's --ent-*). Shown in full for reference. `inline` makes each utility emit var(--surface) etc. directly,
   so a [data-theme] set on any element (not just <html>) re-themes that subtree. The ui-kit's
   side-by-side theme preview needs that. */
@theme inline {
  --color-surface: var(--surface);
  --color-surface-2: var(--surface-2);
  --color-page: var(--page);
  --color-band: var(--band);
  --color-ink: var(--ink);
  --color-ink-muted: var(--ink-muted);
  --color-label: var(--label);
  --color-line: var(--line);
  --color-line-strong: var(--line-strong);
  --color-hairline: var(--hairline);                 /* row dividers inside tables only: divide-hairline (#207) */
  --color-accent: var(--accent);
  --color-accent-ink: var(--accent-ink);
  --color-accent-text: var(--accent-text);
  --color-accent-soft: var(--accent-soft);
  --color-ok: var(--ok);
  --color-warn: var(--warn);
  --color-bad: var(--bad);
  --color-vis-private: var(--vis-private);          /* oconeco/visibility glyph (#166) */
  /* ...sidebar-*, header-*, stripe-*, ent-* the same way. */

  --font-sans: "DM Sans", system-ui, sans-serif;     /* corpusminder pair; brand/brand.css recommends the site pair, switch is a follow-up (#51) */
  --font-display: "DM Serif Display", serif;
}

/* v4's border/divide default is currentColor (v3 used gray-200). Point it at the token, so the
   thousands of bare `border` classes get the theme's REGION border (>= 3:1 on the page, issue #207)
   instead of turning ink-dark. A quiet row divider is the explicit `divide-hairline` / `border-hairline`. */
@layer base {
  *, ::after, ::before, ::backdrop, ::file-selector-button { border-color: var(--line); }
}
```

Rules:

- **No `tailwind.config.js`** and no `@config` escape hatch. Everything is in CSS.
- **No `dark:` variant.** Themes switch tokens; templates never branch on dark mode (corpusminder
  has zero `dark:` uses today; keep it that way).
- `@apply` in a stylesheet other than the entry file needs `@reference "./tailwind-input.css";`
  at its top. Prefer Thymeleaf fragments over `@apply` component classes anyway (policy §3).
- Custom utilities use `@utility name { ... }`, not `@layer utilities`.

## Renames and behaviour changes that bite

The official codemod (`npx @tailwindcss/upgrade`, run on a branch) handles most of this. These
render differently **without failing the build**, so they need the visual check:

| v3 | v4 | Note |
|---|---|---|
| `shadow-sm` / `shadow` | `shadow-xs` / `shadow-sm` | Each step shifts down one |
| `rounded-sm` / `rounded` | `rounded-xs` / `rounded-sm` | Same shift |
| `blur-sm` / `blur` | `blur-xs` / `blur-sm` | Same shift |
| `outline-none` | `outline-hidden` | `outline-none` now really sets `outline-style: none` |
| `ring` (3px, blue-500) | `ring-3` | Bare `ring` is now 1px currentColor; use `ring-accent` for focus |
| `border` (gray-200) | `border` (currentColor) | Fixed globally by the base-layer rule above |
| `flex-shrink-*` / `flex-grow-*` | `shrink-*` / `grow-*` | |
| `bg-opacity-*` etc. | `bg-ink/50` | Modifiers now work on tokens |
| `@tailwind base; …` | `@import "tailwindcss";` | |

## Build

- v4 splits packages: CLI `@tailwindcss/cli`, PostCSS `@tailwindcss/postcss`. Imports and vendor
  prefixes are built in, so drop `postcss-import`, `autoprefixer` and `postcss.config.js` when
  using the CLI.
- npm scripts become `npx @tailwindcss/cli -i <input> -o <output> --minify` (and `--watch`).
- **PoC vs closer to production:**
  - *PoC (corpusminder today):* the built `app.css` is committed and rebuilt by hand with
    `npm run build:css`. It drifts when someone edits a template and forgets to rebuild.
  - *Closer to production:* CI rebuilds and fails if the committed `app.css` differs
    (`git diff --exit-code`), or Gradle builds the CSS (`processResources` depends on it) and
    `app.css` leaves git. Tailwind also publishes standalone v4 executables, which let a JVM
    build pin one binary without `node_modules`. Worth a look if Node is the only reason an app
    needs npm.

## Palette lock (target)

```css
@theme { --color-*: initial; }   /* then the @theme inline token block above */
```

This deletes Tailwind's default palette, so a literal colour class simply doesn't exist, and the
ui-lint literal-colour ratchet becomes a compile-time guarantee.

- **SAMlytics, civicstrata, spring-search-tempo:** turn it on from day one of the migration. It's
  new markup, so there's no backlog.
- **corpusminder:** only after `ui-lint-baseline.txt`'s `literal_colors` reaches 0 (4,100 on
  2026-11-05). Until then, leave the palette in place and keep ratcheting.
- `white`/`black` live in the same namespace. Use `surface`/`ink` tokens instead.

## Migration checklist (per app)

1. Branch. Record **before** screenshots: `/admin/ui-kit` in every theme plus the 3–5 busiest
   pages (Playwright, 1440×1000).
2. Run `npx @tailwindcss/upgrade`; review the diff.
3. Replace the generated `@theme` with the token block above; delete `tailwind.config.js`,
   `postcss.config.js` and `autoprefixer`; add `@source` for the lib.
4. Add the base-layer border rule.
5. Rebuild; take **after** screenshots; diff. Expect differences only where a rename was intended.
6. Update the app's ui-lint rules for renamed classes, and its CLAUDE.md build command.
7. For a Bootstrap app: add the palette lock before writing the first template.
