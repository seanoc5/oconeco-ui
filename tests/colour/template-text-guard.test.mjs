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
