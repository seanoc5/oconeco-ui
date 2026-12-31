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
//  selected (oconeco-ui#413, UI-GEN-15) a selected row (table row, tree node, palette result) must be obvious at a glance:
//          edge   >= 3:1 against the unselected surface (WCAG 1.4.11) and >= 4px wide: the cue that carries the 3:1.
//          fill   >= 1.40:1 against the surface. The fill CANNOT reach 3:1: every text colour (ink, link, warn, ok, ...) must keep
//                 4.5:1 on it and the weakest measures only 4.9-5.1:1 on the old fills, so the room to darken is ~8%. The strongest
//                 fills that still pass measure 1.43 (ledger-green) to 1.59 (high-contrast); the old ones 1.31-1.45. 1.40 sits just
//                 under the weakest new one and above 8 of the 9 old ones.
//          hover  the fill is >= 1.25:1 away from the hover tint, so a hovered row and the selected row never look alike.
//          text   the LABEL element's own computed weight is >= 600 (not the td's or the row's: the label sets its own font-medium, which beats
//                 an inherited weight). Secondary text (snippet, badge, date) keeps its normal weight (< 600) and 4.5:1 on the fill.
const SELECTED = { edge: 3, edgeWidth: 4, fill: 1.40, fillVsHover: 1.25, weight: 600 };
const LEVELS = { light: { pageCard: 1.18, bandCard: 1.40, bandPage: 1.15 }, dark: { pageCard: 4, bandCard: 8 } };
const EXEMPT_FROM_LEVELS = new Set(['high-contrast']);
//  surfaces (oconeco-ui#365) separation that needs no threshold, only "not the same colour": a card header band must not paint the
//          same fill as its card body (white-on-white h2 headers), a table <thead> must not paint the same fill as its <tbody>, and,
//          once themes.css defines --control-bg (#295), a .btn-secondary must not paint the same fill as the card body it sits on.
//          Unlike the level rules above, high-contrast is NOT exempt: its levels come from borders, but a band that is pixel-identical
//          to its body still reads as one flat sheet. Exact RGB equality is the failure, so a one-step difference passes here and is the
//          job of the level thresholds (bands) or of review (table head).
const sameRgb = (a, b) => a.length === 3 && b.length === 3 && a.every((v, i) => v === b[i]);
const MIN = { body: 7, muted: 4.5, heading: 4.5, edge: 3, status: 4.5, link: 4.5, label: 4.5, 'selected-muted': 4.5, headingScale: 1.1, headingWeight: 700 };

const themesCss = process.env.THEMES_CSS
  || path.join(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css');
const HAS_CONTROL_BG = /--control-bg\s*:/.test(fs.readFileSync(themesCss, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''));
const LIB_CSS_DIR = path.join(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/css');
// components.css travels with a THEMES_CSS copy when one sits beside it; otherwise use the lib's own.
const COMPONENTS_CSS = [path.join(path.dirname(themesCss), 'components.css'), path.join(LIB_CSS_DIR, 'components.css')]
  .find((f) => fs.existsSync(f));
const THEMES = [...new Set([...fs.readFileSync(themesCss, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  .matchAll(/data-theme="([a-z0-9-]+)"/g)].map((m) => m[1]))];

// The selected-label markup comes from the REAL sources, not from the fixture: the class strings of the table label, the palette's
// active <li> and its result title are read from table.html and command-palette.js and written onto the fixture's data-src elements,
// so this check fails when the weight sits anywhere but on the label (as it did on a9e95cb: td and <li> bold, label font-medium).
const LIB = path.join(__dirname, '../../../oconeco-ui-lib/src/main/resources');
const tableSrc = fs.readFileSync(path.join(LIB, 'templates/oconeco/table.html'), 'utf8');
const paletteSrc = fs.readFileSync(path.join(LIB, 'static/oconeco/js/command-palette.js'), 'utf8');
const palLabel = (paletteSrc.match(/var PAL_LABEL_CLASS = '([^']*)'/) || [])[1] || '';
const jsString = (expr) => new Function('PAL_LABEL_CLASS', `return ${expr};`)(palLabel); // 'a ' + PAL_LABEL_CLASS, as written in the source
const SRC_CLASSES = {
  'table-label': (tableSrc.match(/<span class="([^"]*)" data-row-label/) || [])[1],
  'pal-active': jsString(paletteSrc.match(/var ROW_ACTIVE_CLASS = ('[^']*');/)[1]).trim(),
  'pal-more': jsString(paletteSrc.match(/label\.className = ('mx-auto text-accent font-medium ' \+ PAL_LABEL_CLASS);/)[1]),
  'pal-title': jsString(paletteSrc.match(/title\.className = ('min-w-0 text-ink font-medium truncate ?'(?: \+ PAL_LABEL_CLASS)?);/)[1]),
};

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
    await page.evaluate((classes) => {
      document.querySelectorAll('[data-src]').forEach((el) => {
        const extra = el.dataset.srcKeep || '';
        el.className = `${classes[el.dataset.src]} ${extra}`.trim();
      });
    }, SRC_CLASSES);
    if (HAS_CONTROL_BG) await page.addStyleTag({ path: COMPONENTS_CSS });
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
        if (row.kind === 'selected') {
          const sh = cs.boxShadow; // "rgb(r, g, b) 4px 0px 0px 0px inset"
          row.fill = rgb(cs.backgroundColor).slice(0, 3);
          row.surface = bgOf(el.parentElement);
          row.edgeColor = rgb((sh.match(/rgba?\([^)]*\)/) || [''])[0]).slice(0, 3);
          row.edgeWidth = parseFloat((sh.replace(/rgba?\([^)]*\)/, '').match(/[\d.]+px/) || ['0'])[0]);
          const label = el.querySelector('[data-selected-label]');
          row.weight = label ? parseInt(getComputedStyle(label).fontWeight, 10) : 0; // the label's own weight, never the td's or the row's
          row.secondary = [...el.querySelectorAll('[data-selected-secondary]')].map((n) => ({ text: n.textContent.trim().slice(0, 16), weight: parseInt(getComputedStyle(n).fontWeight, 10) }));
          row.noSecondary = el.hasAttribute("data-no-secondary"); // label-only row: exempt from the "fixture has secondary text" guard only
          const hov = document.querySelector('[data-hover-sample]');
          row.hover = hov ? rgb(getComputedStyle(hov).backgroundColor).slice(0, 3) : null;
        } else if (row.kind === 'edge') {
          row.edge = rgb(cs.borderTopColor).slice(0, 3);
          row.surface = rgb(cs.backgroundColor).slice(0, 3);
          row.page = rgb(getComputedStyle(document.body).backgroundColor).slice(0, 3);
          row.width = parseFloat(cs.borderTopWidth);
        } else if (row.kind === 'thead' || row.kind === 'tbody') {
          row.fill = bgOf(el);
        } else if (row.kind === 'control') {
          row.fill = rgb(cs.backgroundColor).slice(0, 3);
          row.surface = bgOf(el.parentElement);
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
      if (r.kind === 'thead' || r.kind === 'tbody') continue; // compared as a pair below
      if (r.kind === 'control') {
        if (HAS_CONTROL_BG && sameRgb(r.fill, r.surface)) problems.push(`.btn-secondary fill rgb(${r.fill}) is identical to the card body it sits on (--control-bg must differ from --surface)`);
        continue;
      }
      if (r.kind === 'band') {
        if (sameRgb(r.band, r.surface)) problems.push(`card header band fill rgb(${r.band}) is identical to the card body fill`);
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
      if (r.kind === 'selected') {
        const edge = r.edgeColor.length === 3 ? ratio(r.edgeColor, r.surface) : 0;
        const fill = ratio(r.fill, r.surface);
        const sel = `selected "${r.text}"`;
        if (r.edgeWidth < SELECTED.edgeWidth) problems.push(`${sel}: edge is ${r.edgeWidth}px (< ${SELECTED.edgeWidth}px)`);
        if (edge < SELECTED.edge) problems.push(`${sel}: edge vs surface ${edge.toFixed(2)}:1 (< ${SELECTED.edge}:1)`);
        if (fill < SELECTED.fill) problems.push(`${sel}: fill vs surface ${fill.toFixed(2)}:1 (< ${SELECTED.fill}:1)`);
        if (r.hover && ratio(r.fill, r.hover) < SELECTED.fillVsHover) problems.push(`${sel}: fill vs hover tint ${ratio(r.fill, r.hover).toFixed(2)}:1 (< ${SELECTED.fillVsHover}:1)`);
        if (r.weight < SELECTED.weight) problems.push(`${sel}: label weight ${r.weight} (< ${SELECTED.weight})`);
        if (!r.secondary.length && !r.noSecondary) problems.push(`${sel}: fixture has no secondary text to check`);
        for (const sec of r.secondary) if (sec.weight >= SELECTED.weight) problems.push(`${sel}: secondary "${sec.text}" is bold (${sec.weight}); only the label may be`);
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
    const thead = found.find((r) => r.kind === 'thead');
    const tbody = found.find((r) => r.kind === 'tbody');
    if (!thead || !tbody) problems.push('fixture has no thead/tbody pair to check');
    else if (sameRgb(thead.fill, tbody.fill)) problems.push(`table header fill rgb(${thead.fill}) is identical to the table body fill`);
    expect(problems, `${theme}\n` + problems.join('\n')).toEqual([]);
  });
}
