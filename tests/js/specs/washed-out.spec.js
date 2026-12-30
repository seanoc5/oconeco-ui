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
//  levels  (oconeco-ui#403) the page, the card header band and the white card must read as three separate levels.
//          Light themes, WCAG ratio: page vs card >= 1.18, band vs card >= 1.40, band vs page >= 1.15 (page lighter than band).
//          The old values measured 1.09-1.18 and 1.28-1.38, which is what looked washed out; the new ones measure 1.19-1.28 and 1.41-1.52.
//          Dark themes (color-scheme: dark): a contrast ratio is not comparable at the dark end, so the gap is measured in CIE lightness
//          L* instead: page vs card >= 4, band vs card >= 8 (night measures 4.3 and 8.0 today: pinned, not tightened).
//          high-contrast is exempt from the level rules on purpose: its page is white and its levels come from strong borders.
const LEVELS = { light: { pageCard: 1.18, bandCard: 1.40, bandPage: 1.15 }, dark: { pageCard: 4, bandCard: 8 } };
const EXEMPT_FROM_LEVELS = new Set(['high-contrast']);
const MIN = { body: 7, muted: 4.5, heading: 4.5, edge: 3, status: 4.5, link: 4.5, label: 4.5, headingScale: 1.1, headingWeight: 700 };

const themesCss = process.env.THEMES_CSS
  || path.join(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css');
const THEMES = [...new Set([...fs.readFileSync(themesCss, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  .matchAll(/data-theme="([a-z0-9-]+)"/g)].map((m) => m[1]))];

const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const lstar = (c) => { const y = lum(c); return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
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
        } else if (row.kind === 'band') {
          row.band = rgb(cs.backgroundColor).slice(0, 3);
          row.surface = rgb(getComputedStyle(el.parentElement).backgroundColor).slice(0, 3);
          row.page = rgb(getComputedStyle(document.body).backgroundColor).slice(0, 3);
          row.dark = cs.colorScheme === 'dark' || getComputedStyle(document.documentElement).colorScheme === 'dark';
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
      if (r.kind === 'band') {
        if (EXEMPT_FROM_LEVELS.has(theme)) continue;
        const L = r.dark ? LEVELS.dark : LEVELS.light;
        const gap = r.dark
          ? { pageCard: Math.abs(lstar(r.surface) - lstar(r.page)), bandCard: Math.abs(lstar(r.surface) - lstar(r.band)) }
          : { pageCard: ratio(r.page, r.surface), bandCard: ratio(r.band, r.surface), bandPage: ratio(r.band, r.page) };
        const unit = r.dark ? ' L*' : ':1';
        if (gap.pageCard < L.pageCard) problems.push(`page vs card: ${gap.pageCard.toFixed(2)}${unit} (< ${L.pageCard}${unit})`);
        if (gap.bandCard < L.bandCard) problems.push(`card header band vs card: ${gap.bandCard.toFixed(2)}${unit} (< ${L.bandCard}${unit})`);
        if (!r.dark) {
          if (gap.bandPage < L.bandPage) problems.push(`card header band vs page: ${gap.bandPage.toFixed(2)}:1 (< ${L.bandPage}:1)`);
          if (lum(r.band) >= lum(r.page)) problems.push('card header band is not darker than the page');
        }
        continue;
      }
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
