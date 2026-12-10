// Border and region-fill check for the shared themes (policy P3, issue #207).
// Run: node --test "tests/colour/*.test.mjs"    (no dependencies; the CI `colour` job runs the glob)
//
// Why it exists: the text-contrast test (ThemesCssContrastTest) never looked at borders or region
// fills, so every theme shipped a 1.2:1 region border and "washed out" pages passed CI.
// Rules, for EVERY theme in themes.css (supported and experimental):
//   --line      region border (panel, card, table frame, detail row, input) >= 3:1 on --page AND --surface
//   --hairline  row divider inside a table                                    >= 1.5:1 on --page AND --surface
//   --band      tinted header band                                            >= 1.15:1 on --page AND --surface
//   --surface-2 quiet in-panel tint (footers, hover)                          >= 1.06:1 on --surface
//   --line-strong is never weaker than --line, and is itself >= 3:1.
// (--surface-2 cannot step 1.15 from --page: it sits between --page and white, whose whole range is
//  about 1.18. The visible tinted band is --band, so --band carries the 1.15 rule.)
// Try it: THEMES_CSS=/path/to/weakened-themes.css node --test tests/colour/theme-borders.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export const MIN = { line: 3.0, hairline: 1.5, band: 1.15, surface2: 1.06, lineStrong: 3.0 };

const file = process.env.THEMES_CSS
  ?? new URL("../../oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css", import.meta.url);
const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// Same small reader the Kotlin ThemesCssContrastTest uses: comma selector lists + `--name: #hex;`.
const themes = {};
for (const m of css.matchAll(/((?:\[data-theme="[a-z0-9-]+"\]\s*,?\s*)+)\{([^}]*)\}/g)) {
  const ids = [...m[1].matchAll(/data-theme="([a-z0-9-]+)"/g)].map((x) => x[1]);
  for (const id of ids) {
    themes[id] ??= {};
    for (const d of m[2].matchAll(/--([a-z0-9-]+)\s*:\s*([^;]+);/g)) themes[id][d[1]] = d[2].trim().toUpperCase();
  }
}

const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = (h) => 0.2126 * lin(parseInt(h.slice(1, 3), 16)) + 0.7152 * lin(parseInt(h.slice(3, 5), 16)) + 0.0722 * lin(parseInt(h.slice(5, 7), 16));
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("themes.css parses and has the shared themes", () => {
  assert.ok(Object.keys(themes).length >= 9, `found only ${Object.keys(themes)}`);
  for (const [id, t] of Object.entries(themes))
    for (const tok of ["page", "surface", "surface-2", "band", "line", "line-strong", "hairline"])
      assert.match(t[tok] ?? "", /^#[0-9A-F]{6}$/, `theme ${id} lacks a #rrggbb --${tok}`);
});

test("every theme: region border, hairline, band and surface-2 steps are visible", () => {
  const problems = [];
  const need = (id, name, fg, bg, bgName, min) => {
    const r = ratio(fg, bg);
    if (r < min) problems.push(`${id}: --${name} ${fg} on --${bgName} ${bg} is ${r.toFixed(2)}:1 (< ${min}:1)`);
  };
  for (const [id, t] of Object.entries(themes)) {
    for (const [bgName, bg] of [["page", t.page], ["surface", t.surface]]) {
      need(id, "line", t.line, bg, bgName, MIN.line);
      need(id, "line-strong", t["line-strong"], bg, bgName, MIN.lineStrong);
      need(id, "hairline", t.hairline, bg, bgName, MIN.hairline);
      need(id, "band", t.band, bg, bgName, MIN.band);
    }
    need(id, "surface-2", t["surface-2"], t.surface, "surface", MIN.surface2);
    for (const bgName of ["page", "surface"])
      if (ratio(t["line-strong"], t[bgName]) < ratio(t.line, t[bgName]))
        problems.push(`${id}: --line-strong is weaker than --line on --${bgName}`);
    if (ratio(t.hairline, t.surface) > ratio(t.line, t.surface))
      problems.push(`${id}: --hairline is stronger than --line (they are swapped)`);
  }
  assert.deepEqual(problems, [], "\n" + problems.join("\n"));
});
