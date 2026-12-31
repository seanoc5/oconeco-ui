// Template guard for the "washed-out" rules (oconeco-ui#242). Run: node --test "tests/colour/*.test.mjs"
// The rendered-contrast spec (tests/js/specs/washed-out.spec.js) uses a fixture that mirrors the classes
// the lib templates put on panel titles and table cells. This test pins those template classes, so the
// fixture cannot drift from the templates and a template cannot quietly go back to pale text:
//   1. table and mini-table body cells (<td>) use full ink, never text-ink-muted (muted = secondary metadata only);
//   2. every panel title tag is `text-base font-bold text-ink` (outranks the 14px body cell by size and weight);
//   3. no opacity-* on a body cell or a panel title (state is a pill, never a dimmed row);
//   4. the panel keeps its border-line-strong edge, bg-band header and body divider, and column headers keep
//      their small semibold label style, the other classes the fixture mirrors.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const t = (n) => readFileSync(new URL(`../../oconeco-ui-lib/src/main/resources/templates/oconeco/${n}.html`, import.meta.url), "utf8");

test("table body cells use full ink", () => {
  const cell = t("table").split("\n").find((l) => l.includes("th:class=\"'px-3 py-[var(--cell-py,4px)] text-[length:var(--table-fs,"));
  assert.ok(cell, "table.html body-cell class line not found");
  assert.match(cell, /text-\[length:var\(--table-fs,[^\s]*\)\] leading-\[[^\s]*\] text-ink /, cell);
  assert.doesNotMatch(cell, /ink-muted/, cell);
});

test("mini-table body cells use full ink", () => {
  const cell = t("mini-table").split("\n").find((l) => l.includes("th:class=\"${col.align.name() == 'RIGHT'} ? 'px-2 py-1 align-top"));
  assert.ok(cell, "mini-table.html body-cell class line not found");
  assert.match(cell, /align-top text-ink[ ']/, cell);
  assert.doesNotMatch(cell, /ink-muted/, cell);
});

test("every panel title is text-base font-bold text-ink", () => {
  const titles = t("panel").split("\n").filter((l) => /<h[2-6] th:(case|id)/.test(l));
  assert.equal(titles.length, 5, "expected h2..h6 title lines");
  for (const l of titles) assert.match(l, /class="text-base font-bold text-ink"/, l);
});

test("popout and composer section titles are text-base font-bold text-ink", () => {
  const popoutHeading = t("popout").split("\n").find((l) => /<h[2-6]\b/.test(l));
  assert.ok(popoutHeading, "popout.html section heading not found");
  assert.match(popoutHeading, /class="[^"]*\btext-base font-bold text-ink\b/, popoutHeading);
  assert.doesNotMatch(popoutHeading, /opacity-/, popoutHeading);

  const composerHeading = t("composer").split("\n").find((l) => /<h[2-6]\b/.test(l));
  assert.ok(composerHeading, "composer.html section heading not found");
  assert.match(composerHeading, /class="[^"]*\btext-base font-bold text-ink\b/, composerHeading);
  assert.doesNotMatch(composerHeading, /opacity-/, composerHeading);
});

test("panel keeps its region edge, band and body divider", () => {
  const section = t("panel").split("\n").find((l) => l.includes('class="rounded-lg border border-line-strong bg-surface'));
  assert.ok(section, "panel.html <section> must keep `border border-line-strong bg-surface` (the visible panel edge)");
  assert.match(t("panel"), /data-panel-band class="[^"]*\bbg-band\b/, "panel band must stay bg-band");
  assert.match(t("panel"), /data-panel-body[\s\S]{0,200}class="border-t border-line-strong/, "panel body keeps its border-t divider");
});

test("table column headers stay small semibold label colour", () => {
  const th = t("table").split("\n").find((l) => l.includes('class="px-3 py-1 text-left text-xs font-semibold text-label uppercase"'));
  assert.ok(th, "table.html header cell class changed: update the fixture (washed-out.html) and this guard together");
});

test("no opacity dimming on cell or title class lists", () => {
  const cell = t("table").split("\n").find((l) => l.includes("th:class=\"'px-3 py-[var(--cell-py,4px)] text-[length:var(--table-fs,"));
  assert.doesNotMatch(cell, /opacity-/, cell);
  for (const l of t("panel").split("\n").filter((x) => /<h[2-6] th:(case|id)/.test(x))) assert.doesNotMatch(l, /opacity-/, l);
});

test("tabs fragment keeps UI-GEN-13 active fill and full-ink clickable inactive tabs", () => {
  const tabs = t("tabs").replace(/<!--[\s\S]*?-->/g, "");
  assert.match(tabs, /\bbg-accent text-accent-ink font-semibold\b/, "active tab must use solid bg-accent text-accent-ink font-semibold");
  assert.match(tabs, /\btext-ink hover:bg-surface\b/, "bar inactive tabs must use full text-ink");
  assert.match(tabs, /\btext-ink hover:bg-band\b/, "segmented inactive tabs must use full text-ink");
  assert.doesNotMatch(tabs, /opacity-/, "tabs must never dim inactive or active items with opacity-*");
  assert.doesNotMatch(tabs, /\btitle=/, "tabs must use oconeco/hover-card popovers, never title=");
});

// ---- Selected label weight (oconeco-ui#413, UI-GEN-15) ----
// The selected row's bold must sit on the LABEL element: the label sets its own font-medium, which beats a weight inherited from the
// td or the palette <li>. The washed-out fixture carries the label markup below; these tests pin it to the real sources, so the
// rendered check (washed-out.spec.js) cannot pass on a fixture that has drifted from what the lib ships.
const src = (rel) => readFileSync(new URL(`../../oconeco-ui-lib/src/main/resources/${rel}`, import.meta.url), "utf8");
const fixture = () => readFileSync(new URL("../js/fixtures/washed-out.html", import.meta.url), "utf8");
const PALETTE = "static/oconeco/js/command-palette.js";

test("table row label turns bold itself when its row is selected; the td does not carry the weight", () => {
  const table = t("table");
  const label = table.match(/<span class="([^"]*)" data-row-label/);
  assert.ok(label, "table.html data-row-label span not found");
  assert.match(label[1], /\bfont-medium\b/, "the label keeps its own font-medium (that is why the weight must be set on it)");
  assert.match(label[1], /\[tr\[data-selected=true\]_&\]:font-semibold/, `label must be bold when its row is selected: ${label[1]}`);
  assert.ok(fixture().includes(`class="${label[1]}" data-row-label`), `washed-out.html must carry the label's real class string: ${label[1]}`);
  const td = table.split("\n").find((l) => l.includes("<td class=\"") && l.includes("--cell-py") && l.includes("table-fs") && !l.includes("th:class"));
  assert.ok(td, "table.html primary <td> line not found");
  assert.doesNotMatch(td, /font-semibold|font-bold/, `the td must not carry the selected weight (secondary text would turn bold): ${td}`);
});

test("palette: only the result title turns bold when selected, never the whole <li>", () => {
  const js = src(PALETTE);
  const active = js.match(/var ROW_ACTIVE_CLASS = '([^']*)'/);
  assert.ok(active, "ROW_ACTIVE_CLASS not found");
  assert.doesNotMatch(active[1].replace("[&_.oc-pal-label]:font-semibold", ""), /font-(semi)?bold/, `the <li> must not set a weight (snippets and badges would inherit it): ${active[1]}`);
  assert.match(active[1], /\[&_\.oc-pal-label\]:font-semibold/, active[1]);
  assert.ok(fixture().includes(active[1].trim()), "washed-out.html must carry ROW_ACTIVE_CLASS verbatim");
  assert.match(js, /var PAL_LABEL_CLASS = 'oc-pal-label'/);
  // the four result renderers: two nameSpan rows, the record row title and the result row title (both branches of its ternary)
  const title = js.match(/title\.className = 'min-w-0 text-ink font-medium truncate ' \+ PAL_LABEL_CLASS;/);
  assert.ok(title, "createRecordRow title class not found");
  assert.ok(fixture().includes('class="min-w-0 text-ink font-medium truncate oc-pal-label"'), "washed-out.html must carry the record title's real class string");
  assert.ok(js.includes("'text-accent font-medium truncate ' + PAL_LABEL_CLASS : 'text-ink font-medium truncate ' + PAL_LABEL_CLASS"), "result row title labels both branches");
  assert.equal((js.match(/nameSpan\.className = PAL_LABEL_CLASS;/g) || []).length, 2, "both nameSpan renderers label their text span (not the nameRow that holds badges)");
  assert.ok(js.includes("label.className = 'mx-auto text-accent font-medium ' + PAL_LABEL_CLASS;"), "the Load more row label carries PAL_LABEL_CLASS so it turns bold when active (issue #425)");
});
