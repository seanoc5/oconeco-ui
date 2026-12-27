// Active-tab and segmented-control contrast check across all 9 shared themes (UI-GEN-13, issue #314).
// Run: node --test "tests/colour/*.test.mjs"
// Rules:
//   - Active tab fill (`--accent`) vs strip background (`--band` for BAR, `--surface-2` for SEGMENTED,
//     and `--surface`) >= 3.0:1 (WCAG 1.4.11 non-text UI state contrast).
//   - Active tab text & active badge (`--accent-ink` on `--accent`) >= 4.5:1 (WCAG AA text).
//   - Clickable inactive tab text (`--ink` on `--band` / `--surface-2`) >= 7.0:1 (full ink, never muted).
// Try a weakened theme file: THEMES_CSS=/path/to/weakened-themes.css node --test tests/colour/active-tab-contrast.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ratio } from "./theme-borders.test.mjs";

export const MIN_ACTIVE_FILL = 3.0;
export const MIN_ACTIVE_TEXT = 4.5;
export const MIN_INACTIVE_TEXT = 7.0;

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

test("all 9 themes: active-tab fill (--accent vs --band / --surface-2 >= 3:1) and active text (--accent-ink on --accent >= 4.5:1)", () => {
  assert.ok(Object.keys(themes).length >= 9, `expected >= 9 themes, found ${Object.keys(themes)}`);
  const problems = [];
  for (const [id, t] of Object.entries(themes)) {
    for (const stripBg of ["band", "surface-2", "surface"]) {
      const fillRatio = ratio(t.accent, t[stripBg]);
      if (fillRatio < MIN_ACTIVE_FILL) {
        problems.push(`${id}: --accent ${t.accent} vs --${stripBg} ${t[stripBg]} is ${fillRatio.toFixed(2)}:1 (< ${MIN_ACTIVE_FILL}:1)`);
      }
      const inactiveRatio = ratio(t.ink, t[stripBg]);
      if (inactiveRatio < MIN_INACTIVE_TEXT) {
        problems.push(`${id}: --ink ${t.ink} on --${stripBg} ${t[stripBg]} is ${inactiveRatio.toFixed(2)}:1 (< ${MIN_INACTIVE_TEXT}:1)`);
      }
    }
    const textRatio = ratio(t["accent-ink"], t.accent);
    if (textRatio < MIN_ACTIVE_TEXT) {
      problems.push(`${id}: --accent-ink ${t["accent-ink"]} on --accent ${t.accent} is ${textRatio.toFixed(2)}:1 (< ${MIN_ACTIVE_TEXT}:1)`);
    }
  }
  assert.deepEqual(problems, [], "\n" + problems.join("\n"));
});
