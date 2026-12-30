# Display taxonomy: origin, standing, audience, and Clean / Detailed

Status: **adopted 2026-11-08 as an opt-in cross-app convention (oconeco-ui#4, PR #22); the look ships in `oconeco-ui-lib`.**
Source of the axes: fand-app ADR 0024
(`docs/architecture/decisions/0024-display-taxonomy-origin-standing-audience.md` in seanoc5/fand-app).
This file owns the *look*; the ADR owns what each axis means and how the server derives it.

## The rule in one table

Each axis gets its own visual channel, so a value can carry all three without the cues colliding.

| Axis | Values | Channel | Mark when | Class on the container |
|---|---|---|---|---|
| Standing | official / exploratory | **Border shape**: exploratory is a 2px dashed border; official is the normal solid 1px | Exploratory only, both display modes | `oc-standing-exploratory` |
| Origin | published source / OconEco calculated | **Colour**: a tint on the container plus a chip with glyph and words (blue = source, violet = calculated) | Only when it differs from the page or table default; shown in Detailed mode and in drill-down detail, hidden in Clean | `oc-origin-source`, `oc-origin-calculated` |
| Audience | public / power user | **Lock chip** "Power users" (filled, so it differs from the two outlines) | Power-user content only, and only for a viewer who already received the value | none (chip only) |

Official, public and the app's default origin render **nothing**. Cues mark containers (cards, panels,
columns, page headers), never table cells or rows (ADR 0015 Option B).

## Why these choices

- **Shape for standing, colour for origin.** Sean's mapping (colour = kind, border = standing). Keeping the
  border colour neutral (`--line-strong`) stops the two axes bleeding into each other.
- **Not colour-only.** The dashed border survives grayscale and is paired with an "Exploratory" chip.
  Origin always has a glyph (document vs calculator) and words next to its hue. The lock chip has words.
  In forced-colours mode the hue parts drop and shape and text remain.
- **Hues avoid status colours.** Blue `#1d5aa0` and violet `#763dab` (dark mode `#6aa9e8`, `#b98ae6`) stay clear
  of the greens, ambers and reds that mean ok/warn/bad, and clear of every app's menu family (green, blue,
  teal, slate). Blue and violet are close for some colour-blind viewers, which is why the glyph and words are mandatory.
  Measured against a white card, the light hues are 6.9:1 and 6.9:1; against fand-app's `fand-dark` card (`#17291e`)
  the dark hues are 6.2:1 and 5.7:1. **Those numbers hold only when the matching hue set is in force** (see
  "Dark hues" below): the light hues on `fand-dark` are 2.2:1 and 2.2:1. Ink on a chip tint is at least 8.7:1 on both fand-app themes.
- **Dark mode with no `dark:` variants.** The new tokens are `--oc-origin-source`, `--oc-origin-calculated`,
  `--oc-origin-tint` and the optional `--oc-standing-border`. Everything else is read from the app's existing
  tokens, listed under "Token dependency".
- **Per-app palette fit.** The two origin hues are fixed across apps on purpose: "calculated" must look the
  same in fand-app and SAMlytics. They sit outside the five app colour families in `app-palettes.md`.
  fand-app (green) is the tightest fit; its menu is dark green and its tint is a 14% wash, so the blue and violet read clearly.

## Clean and Detailed

Clean is the default for everyone. Detailed adds decoration, never data: the server decides what is visible. Which columns exist stays with the column chooser; Detailed never adds or removes one.

| Cue | Clean | Detailed |
|---|---|---|
| Standing (exploratory) | Dashed border + "Exploratory" chip | Same |
| Audience (power user) | "Power users" lock chip | Same |
| Origin on a container | Hidden (no tint, no chip) | 14% hue tint + origin chip |
| Origin in drill-down detail | Shown (`.oc-detail-context`) | Shown |
| Other decoration (data-quality colours, denser rows) | Off | On (app-specific, keyed off `data-display="detailed"`) |

**Mechanism** (ADR 0024 section 6): `data-display="clean|detailed"` on `<body>` (the user's default) and
optionally on any card or table. CSS custom properties (`--oc-detailed`, `--oc-origin-display`) inherit, so the
nearest ancestor wins with no specificity fights. Apps that want their own Detailed-only styling can use
`[data-display="detailed"] .thing` or read `--oc-detailed` the same way.

### The control

The toggle is a small **Display** button that opens a native `popover` card. Clean / Detailed is the first
row, labelled "Detail level"; the card has room beneath for more advanced settings, so adding one later is a
new row, not a new button. It comes in two scopes:

- **Page scope** (`user`, in the header or profile area): two choices, Clean | Detailed. Applies to `<body>`, and
  posts to the app (`persistUrl`) so the user's default is stored.
- **Card scope** (`card`, in a panel band or table toolbar): three choices, Same as page | Clean | Detailed.
  Overrides only that card or table; not stored (ADR B7 defers remembering overrides).

The selected choice is filled with the accent **and** shows a check mark, so selection is not colour-only. The
control is keyboard-operable with arrow keys (native radios) and Esc closes the popover. The menu is pinned under its button by `display-mode.js` (flipped above or right-aligned when it would leave the viewport), and Enter on a radio is blocked so it cannot submit a surrounding form. This is a first pass for
trial and error, as the issue asks: expect the copy, the position and the extra-settings rows to change once it is on a real page.

## Using it (Thymeleaf)

```html
<!-- container: class from the server-resolved values; chips: words and glyphs -->
<th:block th:replace="~{oconeco/panel :: panelcue('cand', 'Candidate 3', null, ~{:: tools},
        null, ~{:: body}, 'oc-standing-exploratory oc-origin-calculated',
        ~{oconeco/taxonomy :: chips('exploratory', 'power', 'calculated')})}" />

<!-- the control, once in the header (user scope) and optionally per card -->
<th:block th:replace="~{oconeco/display-mode :: menu('page-display', 'user', ${user.displayMode}, '/prefs/display')}" />
```

Load `oconeco/css/display-taxonomy.css` **after** the app stylesheet (it is unlayered: under Tailwind 4 it beats the
layered `border` utility, under Tailwind 3 it wins on source order) and `oconeco/js/display-mode.js` on any page with the control. A page with its
own container, not a `panel`, adds the same classes to its element and renders `oconeco/taxonomy :: chips`
where the band would be. The `fand-standing-exploratory`, `fand-origin-source` and `fand-origin-calculated`
placeholder classes from ADR 0024 are aliases in the CSS, so fand-app needs no template renames. It gets the final look
only once the token bridge below is in place.

**Render `data-display` on load (the app's job).** `display-mode.js` only reacts to a *change*; it never reads
`current` and applies it. So on every full page load the app must itself write the saved value onto the target:
`<body th:attr="data-display=${user.displayMode}">` for the user scope (omit the attribute for Clean), and the
same on a card or table for a card override other than "Same as page". If it does not, a saved Detailed shows the
Detailed radio checked on a Clean page, and clicking that already-checked radio again fires no `change`, so the
user cannot even re-apply it. The radios' `checked` state and the attribute must come from the same server value.

**Card scope reach.** The card control sets `data-display` on the nearest ancestor that is a `[data-display-card]`,
else a `section`, else a `table`. In a `panel` that is the panel's own `<section>`, which is what you want. In a plain
`div` card there is no such ancestor, so the override lands on an *outer* `section` (the whole page area) or on
nothing. Two rules follow:

- Put `data-display-card` on the element the override should cover (a plain card `div`, or the wrapper around a
  table and its toolbar). It always wins over `section` and `table`.
- Place the control **inside** that element. A control in a toolbar that sits outside both its panel and its table
  resolves to whatever surrounding `section` contains the toolbar and changes that whole area.

Rules for apps:

- The class and the audience chip come from the **service layer's** resolved values. Never use CSS or `th:if`
  as the access gate (ADR 0015 section 5).
- Render the Display control **outside** any other `<form>`. Forms cannot nest: the parser drops the control's own
  form, its radios join the outer form, and the scope and save wiring stop working.
- Put cue classes on containers only; not on `<td>`, `<tr>` or inline numbers.
- The chip fragment draws; the app decides. Pass `null` for an axis that does not apply.

## Token dependency

The CSS reads these as **CSS custom properties** (`var(--x)`), not as Tailwind utilities. An app that has only
`bg-surface` / `text-ink` utilities does not have them.

| Token | Used for | If missing |
|---|---|---|
| `--surface` | chip, menu and selected-segment backgrounds | chip is transparent, menu falls back to `Canvas` |
| `--ink` | chip text, menu text, power-user chip fill | inherits the parent text colour; the power-user chip fills with `#1a1a1a` |
| `--line-strong` | chip outlines, segment outlines, dashed border (unless `--oc-standing-border` is set) | `currentColor` |
| `--accent` | selected segment fill, focus ring | `#1a1a1a` |
| `--accent-ink` | text on the selected segment | `#fff` |
| `--ink-muted`, `--label` (optional) | hint and legend text | inherit |
| `--oc-standing-border` (optional, new) | dashed border colour | `--line-strong` |

Where they exist, the contrast numbers above apply. `tailwind-4.md` maps all seven of them (`--surface`, `--ink`,
`--line-strong`, `--accent`, `--accent-ink`, `--ink-muted`, `--label`) to utilities in its `@theme inline` block, but it
does **not** define their values: each app keeps its own `:root` / `[data-theme]` blocks until the shared `themes.css`
(oconeco-ui#7) ships. So a Tailwind 4 app has them only once it has written those blocks. Where they do not, the fallbacks keep the cues visible but **the contrast claims do not apply until the bridge is
added**.

**fand-app (checked 2026-11-06 with `gh api` on seanoc5/fand-app `master`)** is on Tailwind 3.4.17 + daisyUI 4.12. Its
`tailwind.config.js` maps `surface`, `ink`, `line-strong` and the rest to daisyUI variables as *utilities only*; the one
custom property it defines is `--accent` (in `src/tailwind/app.css`). So `--surface`, `--ink`, `--line-strong` and
`--accent-ink` are undefined there. Its `--line-strong` source, `base-300`, is also too faint for a border that must
read without colour: 2.9:1 on a light card, 2.3:1 on the page, 1.6:1 on `fand-dark`. The bridge, in fand-app's `app.css`:

```css
:root {
  --surface: oklch(var(--b1));
  --ink: oklch(var(--bc));
  --ink-muted: oklch(var(--bc) / 0.6);
  --line-strong: oklch(var(--b3));
  --accent-ink: oklch(var(--ac));
  --oc-standing-border: oklch(var(--bc) / 0.7);   /* 5.5:1 on a light card, 6.4:1 on fand-dark */
}
```

`--accent` is already set there. One residual: white (`accent-content`) on fand's green accent `#5a8a2e` is 4.1:1 for the
selected segment's 12.5px bold text, under 4.5:1; that is fand's palette, so either darken the accent or accept it.
The ordering argument also differs: Tailwind 3 emits unlayered CSS, so load order alone decides ties against
`border-2` / `border-<colour>`; load this file last. The long-term home for the shared tokens is
oconeco-ui#7 (shared themes in the lib, which defines them for every app).

## Dark hues

The two origin hues switch to their dark values in four ways: `data-theme="night"` (the shared dark theme in
`themes.css`), `data-theme="dark"` on `<html>`, no `data-theme` plus `prefers-color-scheme: dark`, or
**`data-oc-scheme="dark"` on `<html>` (or any ancestor)**. An app with other named dark themes
(such as fand-app's `fand-dark`) sets the hook next to its theme name, for
example `<html data-theme="fand-dark" data-oc-scheme="dark">`, or copies the two dark lines into its own theme block:

```css
[data-theme="fand-dark"] { --oc-origin-source: #6aa9e8; --oc-origin-calculated: #b98ae6; }
```

Without that, `fand-dark` keeps the light hues at 2.2:1 and 2.2:1.

**Nested containers.** Because custom properties inherit, every shared light theme (`charcoal`, `ledger-green`,
`public-record-blue`, `federal-teal`, `slate-indigo`, `honey-gold`, `paper`) and `high-contrast` explicitly reset
`--oc-origin-source` and `--oc-origin-calculated` to the light hues, while `[data-theme="night"]` sets the dark hues
on any element. A light-themed container nested inside a `night` page (such as a theme preview card) therefore keeps
readable light-mode hues, and a `night` container nested inside a light page gets dark hues. The light-theme reset sits
before `[data-oc-scheme="dark"]` at equal specificity, so an `<html>` carrying `data-oc-scheme="dark"` next to its
theme name still gets the dark hues.

## Cross-app convention: adopted (opt-in)

Decided 2026-11-08 (operator's call on PR #22, option A): **the standing border is a shared convention, opt-in per
app.** An app uses `oc-standing-exploratory` / `panel :: panelcue` only where it has a real official-versus-exploratory
distinction. Unmarked panels count as official, and an app without that distinction pays nothing (official gets no
marking, so nothing renders and no class is needed). Today that is fand-app (candidates, scenarios, challenges);
SAMlytics candidates and estimates would be the second user. corpusminder, civicstrata and spring-search-tempo have
no such state today and show nothing. Origin and audience stay app-driven because each app defines them differently.
The decision-log row is in `oconeco-ui-policy.md` section 12 and the rule is in the skill.

## Not covered here

- The server side (`Standing` resolver, construct audience, `DisplayMode` column): fand-app#1828's build slice and #1827.
- Per-card remembered overrides: deferred by ADR 0024 B7.
- A `/admin/ui-kit` page rendering every state in every theme: each app's job once it adopts the CSS; the
  fragments render-test in `PanelFragmentTest`.
