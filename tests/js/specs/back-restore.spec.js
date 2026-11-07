// Back-button restore after in-place table paging (issues #8, #25; ported from the retired
// puppeteer harness at scripts/htmx-back-harness, PR #16 round 5).
//
// Mimics how fand-app loads the library: htmx in <head>, hover-card.js and table-expand.js
// `defer` INSIDE <main>, Next/Prev paging with hx-push-url. htmx's history restore re-inserts
// <main>, so the scripts execute again; the load guards and the historyRestore handler must keep
// that from stacking listeners or leaving stale "open" rows behind.
//
// Pages are served by page.route() on a fake http origin (history restore needs a real origin,
// not file://), so no web server is started. Scenarios per htmx build (the two Playwright
// projects): eager/lazy detail rows x history cache hit/miss x (nothing open | a row open before
// paging) x (after Back: click the old row first | open another row first) = 12.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const read = (p) => fs.readFileSync(p);

function rowsHtml(p, lazy) {
  let out = '';
  for (let i = 1; i <= 3; i++) {
    const id = p * 10 + i;
    out += `<tr id="t-row-${id}" tabindex="-1" data-expanded="false"><td><button type="button" data-table-expand-toggle aria-expanded="false"><svg class="table-expand-chevron" width="8" height="8"></svg></button></td>
<td><a href="#r${id}" data-hover-card-trigger="hover-card-${id}">row ${id}</a><div id="hover-card-${id}" class="hidden" popover="auto">card ${id}</div></td><td class="pad">plain</td></tr>
<tr id="t-detail-row-${id}" class="hidden"><td colspan="3">${lazy ? `<div data-table-expand-content hx-get="/detail?id=${id}" hx-trigger="table-expand:load" hx-target="this"></div>` : `<div class="detail">detail ${id}</div>`}</td></tr>`;
  }
  return out;
}

function wrap(p, lazy) {
  const q = (n) => `/page?lazy=${lazy ? 1 : 0}&p=${n}`;
  return `<div id="t-wrap"><table id="t" data-table-expand="kit" ${lazy ? 'data-table-expand-lazy="true"' : ''}><tbody>${rowsHtml(p, lazy)}</tbody></table>
<a data-pager="next" href="${q(p + 1)}" hx-get="${q(p + 1)}" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true">Next</a>
<a data-pager="prev" href="${q(p - 1)}" hx-get="${q(p - 1)}" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true">Prev</a></div>`;
}

async function serve(page, htmxDir) {
  const htmxJs = read(path.join(NODE_MODULES, htmxDir, 'dist/htmx.js'));
  await page.route(`${ORIGIN}/**`, (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const h = req.headers();
    const ok = (body, type) => route.fulfill({ status: 200, contentType: type, body, headers: { 'cache-control': 'no-store' } });
    if (u.pathname === '/htmx.js') return ok(htmxJs, 'text/javascript');
    if (u.pathname.startsWith('/oconeco/js/')) return ok(read(path.join(LIB, path.basename(u.pathname))), 'text/javascript');
    if (u.pathname === '/detail') return ok(`<div id="answers-section">answers for ${u.searchParams.get('id')}</div>`, 'text/html');
    if (u.pathname === '/page') {
      const p = parseInt(u.searchParams.get('p') || '1', 10);
      const lazy = u.searchParams.get('lazy') === '1';
      // Same split as a server that varies on the htmx headers: fragment for in-place paging,
      // full page for first loads and for history-restore requests.
      if (h['hx-request'] && !h['hx-boosted'] && !h['hx-history-restore-request']) return ok(wrap(p, lazy), 'text/html');
      return ok(`<!doctype html><html><head><title>p${p}</title><script src="/htmx.js"></script></head><body><nav>chrome</nav>
<main>${wrap(p, lazy)}
<script src="/oconeco/js/hover-card.js" defer></script>
<script src="/oconeco/js/table-expand.js" defer></script></main></body></html>`, 'text/html');
    }
    return route.fulfill({ status: 404, body: 'nope' });
  });
}

const state = (page) => page.evaluate(() => ({
  vis: Array.from(document.querySelectorAll('tr[id^="t-detail-row-"]')).filter((r) => !r.classList.contains('hidden')).map((r) => r.id),
  flags: Array.from(document.querySelectorAll('tr[id^="t-row-"]')).filter((r) => r.dataset.expanded === 'true').map((r) => r.id),
  answers: document.querySelectorAll('#answers-section').length,
  expandEvents: window.__expandEvents,
}));
const reg = (page) => page.evaluate(() => ({ ...window.__reg }));
const settle = (page, ms = 300) => page.waitForTimeout(ms);

const scenarios = [];
for (const lazy of [false, true]) for (const cache of ['hit', 'miss']) for (const expandFirst of [false, true]) for (const order of ['click11', 'open12']) {
  if (!expandFirst && order === 'open12') continue; // nothing was open, so the order is moot
  scenarios.push({ lazy, cache, expandFirst, order });
}

for (const sc of scenarios) {
  const { lazy, cache, expandFirst, order } = sc;
  const name = `${lazy ? 'lazy' : 'eager'} | cache ${cache} | ${expandFirst ? 'row open before paging' : 'nothing open'} | after Back: ${order === 'open12' ? 'open row 12, then click 11' : 'click 11, then open 12'}`;

  test(name, async ({ page }, testInfo) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    // Count document-level registrations so we can tell whether the library scripts re-ran.
    await page.addInitScript(() => {
      window.__reg = { historyRestore: 0, docClick: 0 };
      const orig = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (t, l, o) {
        if (this === document && t === 'htmx:historyRestore') window.__reg.historyRestore++;
        if (this === document && t === 'click') window.__reg.docClick++;
        return orig.call(this, t, l, o);
      };
      window.__expandEvents = 0;
      document.addEventListener('table:expand', () => window.__expandEvents++, true);
    });
    await serve(page, testInfo.project.metadata.htmxDir);

    await page.goto(`${ORIGIN}/page?lazy=${lazy ? 1 : 0}&p=1`);
    const want = testInfo.project.name.replace('htmx-', '');
    expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
    await expect(page.locator('#t-row-11')).toHaveAttribute('data-table-expand-bound', 'true');
    await settle(page);
    const regAfterLoad = await reg(page);

    if (expandFirst) {
      await page.click('#t-row-11 [data-table-expand-toggle]');
      await expect(page.locator('#t-detail-row-11')).toBeVisible();
    }
    await page.click('a[data-pager="next"]');
    await expect(page.locator('#t-row-21')).toBeAttached();
    expect(new URL(page.url()).searchParams.get('p')).toBe('2');
    await settle(page);

    // "Miss" forces htmx to refetch on Back by dropping its history snapshot cache
    // (sessionStorage in htmx 2, localStorage in 1.9).
    if (cache === 'miss') await page.evaluate(() => { localStorage.removeItem('htmx-history-cache'); sessionStorage.removeItem('htmx-history-cache'); });
    const restored = page.evaluate(() => new Promise((resolve) => {
      document.body.addEventListener('htmx:historyRestore', (e) => resolve(!!(e.detail && e.detail.cacheMiss)), { once: true });
      history.back();
    }));
    expect(await restored).toBe(cache === 'miss');
    await expect(page.locator('#t-row-11')).toBeAttached();
    await settle(page, 500);

    // Library scripts must not have stacked document listeners across the restore.
    expect(await reg(page), 'document listeners after Back').toEqual(regAfterLoad);
    const afterBack = await state(page);
    expect(afterBack.vis, 'rows shown open after Back').toEqual([]);

    const clickRow11 = async () => {
      await page.evaluate(() => { window.__expandEvents = 0; });
      await page.click('#t-row-11 td.pad');
      await settle(page);
      const s = await state(page);
      expect(s.vis, 'open rows after clicking row 11').toEqual(['t-detail-row-11']);
      expect(s.expandEvents, 'table:expand events for one click').toBe(1);
      return s;
    };
    const openRow12 = async () => {
      await page.click('#t-row-12 [data-table-expand-toggle]');
      await settle(page);
      const s = await state(page);
      expect(s.vis, 'open rows after opening row 12').toEqual(['t-detail-row-12']);
      return s;
    };
    const [first, second] = order === 'open12' ? [openRow12, clickRow11] : [clickRow11, openRow12];
    const s1 = await first();
    const s2 = await second();

    // One click on a fresh row toggles exactly once.
    await page.evaluate(() => { window.__expandEvents = 0; });
    await page.click('#t-row-13 [data-table-expand-toggle]');
    await settle(page);
    const s3 = await state(page);
    expect(s3.vis, 'open rows after opening row 13').toEqual(['t-detail-row-13']);
    expect(s3.expandEvents, 'table:expand events for row 13').toBe(1);

    // The fixed-id lazy detail must never be duplicated.
    expect(Math.max(afterBack.answers, s1.answers, s2.answers, s3.answers), '#answers-section count').toBeLessThanOrEqual(1);

    // Hover card still works after the restore.
    await page.hover('#t-row-12 a[data-hover-card-trigger]');
    await expect(page.locator('#hover-card-12')).not.toHaveClass(/hidden/);

    expect(errors, 'page errors').toEqual([]);
  });
}
