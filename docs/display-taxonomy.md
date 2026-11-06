# Display taxonomy: origin, standing, audience, and Clean / Detailed

Status: **proposed look, shipped in `oconeco-ui-lib`; the cross-app convention is awaiting Sean's call** (oconeco-ui#4).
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
- **Hues avoid status colours.** Blue `#1f5fa8` and violet `#7a3fb0` (dark mode `#6aa9e8`, `#b98ae6`) stay clear
  of the greens, ambers and reds that mean ok/warn/bad, and clear of every app's menu family (green, blue,
  teal, slate). Blue and violet are close for some colour-blind viewers, which is why the glyph and words are mandatory.
  Hue against the page surface is at least 6.2:1 in both modes; ink on a chip tint is at least 9.4:1.
- **Dark mode with no `dark:` variants.** The only new tokens are `--oc-origin-source` and `--oc-origin-calculated`,
  with dark values under `[data-theme="dark"]` and `prefers-color-scheme`. Everything else is existing tokens
  (`--surface`, `--ink`, `--line-strong`, `--accent`).
- **Per-app palette fit.** The two origin hues are fixed across apps on purpose: "calculated" must look the
  same in fand-app and SAMlytics. They sit outside the five app colour families in `app-palettes.md`.
  fand-app (green) is the tightest fit; its menu is dark green and its tint is a 14% wash, so the blue and violet read clearly.

## Clean and Detailed

Clean is the default for everyone. Detailed adds decoration, never data: the server decides what is visible.

| Cue | Clean | Detailed |
|---|---|---|
| Standing (exploratory) | Dashed border + "Exploratory" chip | Same |
| Audience (power user) | "Power users" lock chip | Same |
| Origin on a container | Hidden (no tint, no chip) | 14% hue tint + origin chip |
| Origin in drill-down detail | Shown (`.oc-detail-context`) | Shown |
| Other decoration (data-quality colours, dense rows, extra columns) | Off | On (app-specific, keyed off `data-display="detailed"`) |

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
control is keyboard-operable with arrow keys (native radios) and Esc closes the popover. This is a first pass for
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

Load `oconeco/css/display-taxonomy.css` **after** the Tailwind build (it is deliberately unlayered so the dashed
border beats the `border` utility) and `oconeco/js/display-mode.js` on any page with the control. A page with its
own container, not a `panel`, adds the same classes to its element and renders `oconeco/taxonomy :: chips`
where the band would be. The `fand-standing-exploratory`, `fand-origin-source` and `fand-origin-calculated`
placeholder classes from ADR 0024 are aliases in the CSS, so fand-app gets the final look before it renames anything.

Rules for apps:

- The class and the audience chip come from the **service layer's** resolved values. Never use CSS or `th:if`
  as the access gate (ADR 0015 section 5).
- Put cue classes on containers only; not on `<td>`, `<tr>` or inline numbers.
- The chip fragment draws; the app decides. Pass `null` for an axis that does not apply.

## Cross-app convention: proposed

Proposal: **adopt the standing border as the shared convention, opt-in per app.** An app uses it only where it
has a real official-versus-exploratory distinction. Today that is fand-app (candidates, scenarios, challenges).
SAMlytics candidates and estimates would be the second user. corpusminder, civicstrata and spring-search-tempo have
no such state today and show nothing (official has no marking, so a non-user pays nothing). Origin and audience
stay app-driven because each app defines them differently. If accepted, it becomes a policy decision-log row and a
short rule in the skill; until then this file is the reference and the skill points to it as "proposed".

## Not covered here

- The server side (`Standing` resolver, construct audience, `DisplayMode` column): fand-app#1828's build slice and #1827.
- Per-card remembered overrides: deferred by ADR 0024 B7.
- A `/admin/ui-kit` page rendering every state in every theme: each app's job once it adopts the CSS; the
  fragments render-test in `PanelFragmentTest`.
