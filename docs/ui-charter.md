# OconEco UI Charter

*One page, plain English, owned by the operator. This is the top layer of all UI guidance: when anything below it disagrees, this page wins. Rules with ids live in [rules-index.md](rules-index.md); the checks that enforce them run in CI.*

**Who it is for:** expert by default, learnable by a newcomer without training.

**When goals collide, the earlier one wins:**
don't lose user work › accessible and keyboard-operable › predictable › recognisable › dense › attractive.

## Two modes

- **Workspace.** Staff working all day at a desktop. Dense rows (28px), keyboard first, body text 15px and table text at least 14px.
- **Public / Viewer.** Readers who visit now and then, often on a phone. Bigger, easier text (15–16px), clear first-visit hints, forgiving mouse and touch, and never a link to a page that will say "no".

Each page declares which mode it is in. Don't mix them on one page.

## What a page looks like

1. **Data first.** On a desktop list page the first row of data starts within about the top 160px. No wall of stat cards pushing the table down.
2. **Four visible layers, never white on white.** A shaded background, a bordered card on it, a tinted strip for the card's title and the table's header row, and filled buttons and inputs on top.
3. **Two strengths of line.** Boxes and regions get a firm outline. Rows inside a table and groups inside a box get a faint one.
4. **Colour is rationed.** Per page: one accent, at most three status colours, one family of category colours, everything else plain ink. Per table row: at most two coloured signals (for example status plus type).
5. **Tables stay narrow where the data is narrow.** Put small tables side by side; don't stretch three columns across 1,900px.
6. **Prose stays readable.** Cap long text at about 68 characters wide. Where text sits next to replies or actions, show two columns when there is room and stack them when the panel gets narrow.

## When things go wrong or are empty

Every empty list, "not allowed", "not found" and "something broke" page stays inside the normal app frame, says why in one plain sentence, and offers one working next click. Never raw data, never "999 – None".

## How rules are kept small

- Every rule says how it is enforced: built into a component, checked automatically, or left to human judgement. Only human judgement earns a paragraph of prose.
- One complaint on one page is a fix. It becomes a rule when it shows up on a second page or in a second app.
- The guidance has five layers: this page; one-page specs per pattern (table, tree, panel, filters, form, tabs, search box, frame, progress, detail page); contract notes beside each component and the live kit page; automatic checks; and archived history.

*Starter page for apps that can't use the shared library: [ui-charter-reference.html](ui-charter-reference.html).*
