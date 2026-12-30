const path = require('path');
const { test, expect } = require('@playwright/test');

// Issue #410: clicking a row of a details-panel table (data-table-expand="panel") loads the row's details
// through htmx.ajax. With no `source`, htmx puts `htmx-request` on <body> for the whole request, which
// turns on every `.htmx-indicator` on the page, including the table's own "Loading..." line above the
// rows, so the rows jumped down on each click. The fix gives the request its own hidden source element.
// These tests hold the details response open so the request is provably still running when we look.
// Served from a fake http origin (page.route) so the requests are real XHRs we can delay.
const ORIGIN = 'http://fixture.test';
const LIB = path.join(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NM = path.join(__dirname, '../node_modules');

const TABLE = `<table id="p" data-table-expand="panel" data-details-panel-target="#details" data-one-line="true">
      <tbody>
        <tr id="p-row-1" tabindex="-1" data-expanded="false" data-row-id="1" data-panel-href="/panel/1"><td id="p-cell-1">Watch item one</td></tr>
        <tr id="p-row-2" tabindex="-1" data-expanded="false" data-row-id="2" data-panel-href="/panel/2"><td id="p-cell-2">Watch item two</td></tr>
      </tbody>
    </table>`;

const PAGE = `<!doctype html><html><head><title>panel</title>
<script src="/htmx.js"></script><script src="/tinykeys.js"></script><script src="/lib/keymap.js"></script><script src="/lib/htmx-resilience.js"></script>
<style>
  /* Stands in for the apps' CSS: the Loading line takes no room until a request shows it (htmx's own
     default only fades it, which would not move the rows). */
  .htmx-indicator{display:none}
  .htmx-request .htmx-indicator, .htmx-request.htmx-indicator{display:block}
  td{padding:2px 8px;font-size:14px;line-height:20px}
</style></head>
<body>
  <div id="p-wrap">
    <div id="p-loading" class="htmx-indicator">Loading&hellip;</div>
    ${TABLE}
  </div>
  <button id="rerender" hx-get="/table" hx-target="#p-wrap" hx-swap="innerHTML">Re-render</button>
  <button id="load-flaky" hx-get="/flaky" hx-target="#details" hx-swap="innerHTML">Flaky</button>
  <div id="details" data-panel-body></div>
  <script src="/lib/table-expand.js"></script>
</body></html>`;

// Serves the page, htmx and the widget; each /panel/N response is held until release(N) is called.
async function open(page, testInfo) {
  const htmxDir = testInfo.project.metadata.htmxDir;
  const gates = {};
  const seen = [];
  let flakyCalls = 0;
  const gate = (n) => (gates[n] ||= (() => { let r; const p = new Promise((res) => { r = res; }); return { p, r }; })());
  await page.route(ORIGIN + '/**', async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/htmx.js') return route.fulfill({ path: `${NM}/${htmxDir}/dist/htmx.min.js`, contentType: 'text/javascript' });
    if (u.pathname === '/tinykeys.js') return route.fulfill({ path: `${NM}/tinykeys/dist/tinykeys.umd.js`, contentType: 'text/javascript' });
    if (u.pathname.startsWith('/lib/')) return route.fulfill({ path: path.join(LIB, path.basename(u.pathname)), contentType: 'text/javascript' });
    if (u.pathname === '/table') return route.fulfill({ contentType: 'text/html', body: TABLE });
    if (u.pathname === '/flaky') {
      flakyCalls += 1;
      if (flakyCalls === 1) return route.fulfill({ status: 500, contentType: 'text/html', body: 'boom' });
      seen.push('flaky');
      await gate('flaky').p;
      return route.fulfill({ contentType: 'text/html', body: '<p id="panel-body">Recovered</p>' });
    }
    const m = u.pathname.match(/^\/panel\/(\d+)$/);
    if (m) {
      seen.push(m[1]);
      await gate(m[1]).p;
      return route.fulfill({ contentType: 'text/html', body: `<p id="panel-body">Details ${m[1]}</p>` });
    }
    if (u.pathname === '/page') return route.fulfill({ contentType: 'text/html', body: PAGE });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(ORIGIN + '/page');
  const want = testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
  await expect(page.locator('#p-row-1')).toHaveAttribute('data-table-expand-bound', 'true');
  return { release: (n) => gate(n).r(), seen };
}

test.beforeEach(({ page }) => { page.on('pageerror', (e) => { throw e; }); });

test('while the details request runs, <body> is not marked htmx-request, the Loading line stays hidden and the rows do not move', async ({ page }, testInfo) => {
  const { release, seen } = await open(page, testInfo);
  const topBefore = (await page.locator('#p-row-2').boundingBox()).y;
  await expect(page.locator('#p-loading')).toBeHidden();

  await page.locator('#p-cell-1').click();
  await expect.poll(() => seen.length).toBe(1); // the request is on the wire and held open

  await expect(page.locator('body')).not.toHaveClass(/htmx-request/);
  await expect(page.locator('#p-loading')).toBeHidden();
  expect((await page.locator('#p-row-2').boundingBox()).y).toBe(topBefore);

  release(1);
  await expect(page.locator('#panel-body')).toHaveText('Details 1');
  await expect(page.locator('body')).not.toHaveClass(/htmx-request/);
  expect((await page.locator('#p-row-2').boundingBox()).y).toBe(topBefore);
});

test('clicking a second row while the first details request runs still ends with the second row in the panel', async ({ page }, testInfo) => {
  const { release, seen } = await open(page, testInfo);
  await page.locator('#p-cell-1').click();
  await expect.poll(() => seen.length).toBe(1);
  await page.locator('#p-cell-2').click();
  await expect(page.locator('#p-row-2')).toHaveAttribute('aria-current', 'true');

  // Let both finish in whatever order htmx sends them (it may queue the second behind the first).
  release(1);
  await expect.poll(() => seen.length).toBe(2);
  release(2);

  await expect(page.locator('#panel-body')).toHaveText('Details 2');
  await expect(page.locator('#p-row-2')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#p-row-1')).not.toHaveAttribute('aria-current', 'true');
  await expect(page.locator('body')).not.toHaveClass(/htmx-request/);
});

// Review of PR #418: htmx queues requests per source element. A source per table node meant a table
// re-rendered by a sort, page change or poll got a fresh queue (and left the old element behind), so a
// slow earlier response could land after, and over, the newer row's panel. The source is keyed by the
// panel target instead.
test('re-rendering the table while a details request is held open: a late first response never overwrites the second row, and one hidden source exists', async ({ page }, testInfo) => {
  const { release, seen } = await open(page, testInfo);
  await page.locator('#p-cell-1').click();
  await expect.poll(() => seen.length).toBe(1); // request 1 held open

  await page.locator('#rerender').click();
  await expect(page.locator('#p-row-2')).toHaveAttribute('data-table-expand-bound', 'true');
  await page.locator('#p-cell-2').click();
  await expect(page.locator('#p-row-2')).toHaveAttribute('aria-current', 'true');

  release(2); // request 2 may be sent now or queued: either way it must be the last word
  release(1); // the first, slow response arrives late
  await expect(page.locator('#panel-body')).toHaveText('Details 2');
  await page.waitForTimeout(300); // a stray late response would have landed by now
  await expect(page.locator('#panel-body')).toHaveText('Details 2');
  await expect(page.locator('[data-table-panel-source]')).toHaveCount(1);
  await expect(page.locator('body')).not.toHaveClass(/htmx-request/);
});

test('Retry on a failed details load does not mark <body> with htmx-request', async ({ page }, testInfo) => {
  const { release, seen } = await open(page, testInfo);
  await page.locator('#load-flaky').click();
  const retry = page.locator('#details [data-oc-resilience-retry]');
  await expect(retry).toBeVisible();

  await retry.click();
  await expect.poll(() => seen.length).toBe(1); // the retry request is on the wire and held open
  await expect(page.locator('body')).not.toHaveClass(/htmx-request/);
  await expect(page.locator('#p-loading')).toBeHidden();

  release('flaky');
  await expect(page.locator('#panel-body')).toHaveText('Recovered');
  await expect(page.locator('body')).not.toHaveClass(/htmx-request/);
});
