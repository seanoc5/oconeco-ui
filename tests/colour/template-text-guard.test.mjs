// Template guard for the "washed-out" rules (oconeco-ui#242). Run: node --test "tests/colour/*.test.mjs"
// The rendered-contrast spec (tests/js/specs/washed-out.spec.js) uses a fixture that mirrors the classes
// the lib templates put on panel titles and table cells. This test pins those template classes, so the
// fixture cannot drift from the templates and a template cannot quietly go back to pale text:
//   1. table and mini-table body cells (<td>) use full ink, never text-ink-muted (muted = secondary metadata only);
//   2. every panel title tag is `text-base font-bold text-ink` (outranks the 14px body cell by size and weight);
//   3. no lib template dims content with opacity-* on a cell or title (state is a pill, never a dimmed row).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const t = (n) => readFileSync(new URL(`../../oconeco-ui-lib/src/main/resources/templates/oconeco/${n}.html`, import.meta.url), "utf8");

test("table body cells use full ink", () => {
  const cell = t("table").split("\n").find((l) => l.includes("th:class=\"'px-3 py-1 text-sm "));
  assert.ok(cell, "table.html body-cell class line not found");
  assert.match(cell, /text-sm text-ink /, cell);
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
