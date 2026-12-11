// Solid status fills (toast.js toasts and history icons) must carry readable text in every theme.
// toast.js pairs bg-ok / bg-bad / bg-warn with text-surface and bg-accent with text-accent-ink
// (policy P3, issue #245). Run: node --test "tests/colour/*.test.mjs"
// Try it: THEMES_CSS=/path/to/weakened-themes.css node --test tests/colour/status-fill-contrast.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ratio } from "./theme-borders.test.mjs";

export const MIN_TEXT = 4.5;
const file = process.env.THEMES_CSS
  ?? new URL("../../oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css", import.meta.url);
const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

const themes = {};
for (const m of css.matchAll(/((?:\[data-theme="[a-z0-9-]+"\]\s*,?\s*)+)\{([^}]*)\}/g)) {
  for (const id of [...m[1].matchAll(/data-theme="([a-z0-9-]+)"/g)].map((x) => x[1])) {
    themes[id] ??= {};
    for (const d of m[2].matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) themes[id][d[1]] = d[2].trim().toUpperCase();
  }
}

// [fill token, text token] exactly as toast.js uses them.
const PAIRS = [["ok", "surface"], ["bad", "surface"], ["warn", "surface"], ["accent", "accent-ink"]];

test("the status fills are real utilities in the @theme block", () => {
  for (const [fill, text] of PAIRS)
    for (const tok of [fill, text])
      assert.match(css, new RegExp(`--color-${tok}:\\s*var\\(--${tok}\\)`), `no bg-/text-${tok} utility in @theme`);
});

test("all 9 themes: toast text and icons are >= 4.5:1 on solid status fills", () => {
  assert.ok(Object.keys(themes).length >= 9, `found only ${Object.keys(themes)}`);
  const problems = [];
  for (const [id, t] of Object.entries(themes))
    for (const [fill, text] of PAIRS) {
      const r = ratio(t[text], t[fill]);
      if (r < MIN_TEXT) problems.push(`${id}: --${text} ${t[text]} on --${fill} ${t[fill]} is ${r.toFixed(2)}:1 (< ${MIN_TEXT}:1)`);
    }
  assert.deepEqual(problems, [], "\n" + problems.join("\n"));
});
