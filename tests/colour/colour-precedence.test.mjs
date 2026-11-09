// Colour-precedence check (policy section 3 "Colour meanings"; issue #53).
// Run: node --test "tests/colour/*.test.mjs"    (no dependencies)
// All rules read palettes.json: change the order, a threshold, a colour or an exception there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync(new URL("./palettes.json", import.meta.url), "utf8"));
const { thresholds, apps } = data; // data.precedence documents the order; checkedPairs lists (higher, lower) pairs, written high-to-low
const exceptions = data.exceptions ?? [];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function lab(hex) {
  const [r, g, b] = rgb(hex).map(lin);
  const xyz = [0.4124 * r + 0.3576 * g + 0.1805 * b, 0.2126 * r + 0.7152 * g + 0.0722 * b, 0.0193 * r + 0.1192 * g + 0.9505 * b];
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [fx, fy, fz] = [xyz[0] / 0.95047, xyz[1], xyz[2] / 1.08883].map(f);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}
export const deltaE = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

const excused = (app, rule, subject) =>
  exceptions.find((e) => e.app === app && e.rule === rule && e.subject === subject);

const problems = [];
for (const [app, p] of Object.entries(apps)) {
  // Rule 1: every status colour meets 3:1 against the page tint it sits on.
  for (const [name, hex] of Object.entries(p.status)) {
    const c = contrast(hex, p.page);
    if (c < thresholds.statusOnPageContrast && !excused(app, "status-contrast", name))
      problems.push(`${app}: status ${name} ${hex} on page ${p.page} is ${c.toFixed(2)}:1 (< ${thresholds.statusOnPageContrast}:1)`);
  }
  // Rule 2: a lower meaning differs from every higher meaning present in the same app.
  for (const [higher, lower] of data.checkedPairs)
    for (const [hn, hh] of Object.entries(p[higher] ?? {}))
        for (const [ln, lh] of Object.entries(p[lower] ?? {})) {
          const subject = `${higher}.${hn}/${lower}.${ln}`;
          const d = deltaE(hh, lh);
          if (d < thresholds.higherVsLowerDeltaE && !excused(app, "precedence-distinct", subject))
            problems.push(`${app}: ${subject} ${hh} vs ${lh} differ by dE ${d.toFixed(1)} (< ${thresholds.higherVsLowerDeltaE})`);
        }
}

test("every app: status colours readable on the page tint and distinct from higher meanings", () => {
  assert.deepEqual(problems, [], "\n" + problems.join("\n"));
});
test("exceptions each give a reason", () => {
  for (const e of exceptions) assert.ok(e.reason && e.reason.length > 10, JSON.stringify(e));
});
