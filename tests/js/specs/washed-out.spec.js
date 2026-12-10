// "Washed-out page" check (oconeco-ui#242): renders a table panel and a detail panel with the lib's own
// themes.css in EVERY theme and fails when text or panel-edge contrast drops below the thresholds.
// Runs in a real browser on computed styles, so it sees what a person sees (cascade, fills behind text),
// which the token-pair tests in tests/colour cannot. Try a weakened theme file:
//   THEMES_CSS=/abs/path/weakened-themes.css npx playwright test washed-out
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');

// Thresholds and why (documented in docs/oconeco-ui-policy.md P3 "Washed-out check"):
//  body    7:1   content text (table cells, values) is full ink; WCAG AAA, the policy's "AAA for body text where possible".
//                Full ink measures >= 11.6:1 in every theme; --ink-muted measures 5.2-5.6:1 in eight of nine (10.9 in
//                high-contrast), so 7 leaves room and catches muted ink used for content in those eight.
//  muted   4.5:1 secondary metadata only; WCAG AA.
//  heading 4.5:1 AND weight >= 700 AND size >= 1.1x the body cell size: a title must outrank body text by weight and size.
//  edge    3:1   a panel's border against the page and against the panel fill (WCAG 1.4.11 non-text contrast).
//  status  4.5:1 text on a --ok/--warn/--bad-soft fill.
const MIN = { body: 7, muted: 4.5, heading: 4.5, edge: 3, status: 4.5, link: 4.5, label: 4.5, headingScale: 1.1, headingWeight: 700 };

const themesCss = process.env.THEMES_CSS
  || path.join(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css');
const THEMES = [...new Set([...fs.readFileSync(themesCss, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  .matchAll(/data-theme="([a-z0-9-]+)"/g)].map((m) => m[1]))];

const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Only the htmx-2.0.11 project runs it: nothing here depends on htmx.
test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'htmx-2.0.11', 'theme check is htmx independent'); });

test('themes.css lists the themes the check covers', () => {
  expect(THEMES.length).toBeGreaterThanOrEqual(9);
});

for (const theme of THEMES) {
  test(`${theme}: text and panel edges are not washed out`, async ({ page }) => {
    const url = pathToFileURL(path.join(__dirname, '..', 'fixtures', 'washed-out.html')).href
      + `?theme=${theme}` + (process.env.THEMES_CSS ? `&css=${encodeURIComponent(pathToFileURL(process.env.THEMES_CSS).href)}` : '');
    await page.goto(url);
    const found = await page.evaluate(() => {
      const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
      const bgOf = (el) => { // first ancestor-or-self fill that is not transparent
        for (let e = el; e; e = e.parentElement) {
          const c = rgb(getComputedStyle(e).backgroundColor);
          if (c.length >= 3 && (c.length === 3 || c[3] > 0)) return c.slice(0, 3);
        }
        return [255, 255, 255];
      };
      const out = [];
      document.querySelectorAll('[data-check]').forEach((el) => {
        const cs = getComputedStyle(el);
        const row = { kind: el.dataset.check, text: el.textContent.trim().slice(0, 24), size: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight, 10) };
        if (row.kind === 'edge') {
          row.edge = rgb(cs.borderTopColor).slice(0, 3);
          row.surface = rgb(cs.backgroundColor).slice(0, 3);
          row.page = rgb(getComputedStyle(document.body).backgroundColor).slice(0, 3);
          row.width = parseFloat(cs.borderTopWidth);
        } else {
          row.fg = rgb(cs.color).slice(0, 3);
          row.bg = bgOf(el);
        }
        out.push(row);
      });
      return out;
    });

    const problems = [];
    const bodySize = found.find((r) => r.kind === 'body').size;
    for (const r of found) {
      if (r.kind === 'edge') {
        if (r.width < 1) problems.push(`panel "${r.text}": border is ${r.width}px`);
        for (const [n, bg] of [['page', r.page], ['panel fill', r.surface]]) {
          const c = ratio(r.edge, bg);
          if (c < MIN.edge) problems.push(`panel edge vs ${n}: ${c.toFixed(2)}:1 (< ${MIN.edge}:1)`);
        }
        continue;
      }
      const c = ratio(r.fg, r.bg);
      if (c < MIN[r.kind]) problems.push(`${r.kind} text "${r.text}": ${c.toFixed(2)}:1 (< ${MIN[r.kind]}:1)`);
      if (r.kind === 'heading') {
        if (r.weight < MIN.headingWeight) problems.push(`heading "${r.text}": weight ${r.weight} (< ${MIN.headingWeight})`);
        if (r.size < bodySize * MIN.headingScale) problems.push(`heading "${r.text}": ${r.size}px is not ${MIN.headingScale}x the ${bodySize}px body text`);
      }
    }
    expect(problems, `${theme}\n` + problems.join('\n')).toEqual([]);
  });
}
