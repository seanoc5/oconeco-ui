const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

// Issue #21: in-place table + browser Back. Served from a fake http origin (page.route) because
// htmx history needs real same-origin pushState and a server round trip for a cache miss.
const ORIGIN = 'http://fixture.test';
const LIB = path.join(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NM = path.join(__dirname, '../node_modules');

function wrap(p) {
  const rows = [1, 2, 3].map((i) => `<tr id="t-row-${p}${i}" tabindex="0"><td><input type="checkbox" data-bulk-row-checkbox id="cb${p}${i}"></td>
<td>row ${p}${i}</td></tr><tr id="t-detail-row-${p}${i}" class="hidden"><td colspan="2">detail</td></tr>`).join('');
  return `<div id="t-wrap"><div id="t-bulk-bar" class="hidden"><span data-bulk-count>0 selected</span></div>
<table id="t" data-bulk-select="kit" data-table-expand="kit"><thead><tr><th><input type="checkbox" data-bulk-select-all-page></th><th>x</th></tr></thead>
<tbody>${rows}</tbody></table>
<a data-pager="next" href="/page?p=${p + 1}" hx-get="/page?p=${p + 1}" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true">Next</a></div>`;
}

async function open(page, testInfo) {
  const htmxDir = testInfo.project.metadata.htmxDir;
  await page.route(ORIGIN + '/**', (route) => {
    const u = new URL(route.request().url());
    const h = route.request().headers();
    if (u.pathname === '/htmx.js') return route.fulfill({ path: `${NM}/${htmxDir}/dist/htmx.min.js`, contentType: 'text/javascript' });
    if (u.pathname === '/tinykeys.js') return route.fulfill({ path: `${NM}/tinykeys/dist/tinykeys.umd.js`, contentType: 'text/javascript' });
    if (u.pathname.startsWith('/lib/')) return route.fulfill({ path: path.join(LIB, path.basename(u.pathname)), contentType: 'text/javascript' });
    if (u.pathname === '/page') {
      const p = parseInt(u.searchParams.get('p') || '1', 10);
      const headers = { vary: 'HX-Request, HX-History-Restore-Request', 'cache-control': 'no-store' };
      if (h['hx-request'] && !h['hx-history-restore-request']) return route.fulfill({ body: wrap(p), contentType: 'text/html', headers });
      return route.fulfill({ contentType: 'text/html', headers, body: `<!doctype html><html><head><title>p${p}</title>
<script src="/htmx.js"></script><script src="/tinykeys.js"></script><script src="/lib/keymap.js"></script></head>
<style>.hidden{display:none}</style><body><main>${wrap(p)}</main>
<script src="/lib/table-expand.js"></script><script src="/lib/bulk-select-kit.js"></script></body></html>` });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(ORIGIN + '/page?p=1');
  const want = testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
}

async function back(page, cache) {
  if (cache === 'miss') {
    await page.evaluate(() => { localStorage.removeItem('htmx-history-cache'); sessionStorage.removeItem('htmx-history-cache'); });
  }
  const restored = page.evaluate(() => new Promise((r) => document.body.addEventListener('htmx:historyRestore', (e) => r(!!(e.detail && e.detail.cacheMiss)), { once: true })));
  await page.evaluate(() => history.back());
  expect(await restored).toBe(cache === 'miss');
  await expect(page.locator('#t-row-11')).toBeVisible();
}

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => { expect(pageErrors).toEqual([]); });

for (const cache of ['hit', 'miss']) {
  test(`bulk bar matches the ticked boxes after Back (cache ${cache})`, async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.check('#cb11');
    await page.check('#cb12');
    await expect(page.locator('#t-bulk-bar [data-bulk-count]')).toHaveText('2 selected');
    await page.click('a[data-pager="next"]');
    await expect(page.locator('#t-row-21')).toBeVisible();
    await back(page, cache);

    const ticked = await page.locator('[data-bulk-row-checkbox]:checked').count();
    await expect(page.locator('#t-bulk-bar [data-bulk-count]')).toHaveText(`${ticked} selected`);
    await expect(page.locator('#t-bulk-bar')).toHaveClass(ticked === 0 ? /hidden/ : /^(?!.*hidden)/);
    // The bar's own checkboxes still drive it after the restore.
    await page.check('#cb13');
    await expect(page.locator('#t-bulk-bar [data-bulk-count]')).toHaveText(`${ticked + 1} selected`);
  });
}

test('Escape after paging with a row open does not need a second press', async ({ page }, testInfo) => {
  await open(page, testInfo);
  // A real outer layer beneath the table's: Escape must reach it, not the dead table layer.
  await page.evaluate(() => { window.__outer = 0; window.keymap.pushLayer('outer', () => { window.__outer++; }); });
  await page.click('#t-row-11 td:nth-child(2)');
  await expect(page.locator('#t-detail-row-11')).toBeVisible();
  // restoreExpandedState runs from htmx.onLoad after the swap settles, not when the new row first shows.
  const settled = page.evaluate(() => new Promise((r) => document.body.addEventListener('htmx:afterSettle', () => setTimeout(r, 0), { once: true })));
  await page.click('a[data-pager="next"]');
  await settled;
  await expect(page.locator('#t-row-21')).toBeVisible();
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__outer)).toBe(1);
});

// PR #30 review caveat: after Back on a cache hit, a row that was open before paging was claimed to
// still show open while ignoring Escape and clicks. The handler collapses it, so assert the whole
// chain: nothing open, a click opens a row, and one Escape closes it (not a second press).
for (const cache of ['hit', 'miss']) {
  test(`row open before paging: Back closes it, click reopens, one Escape closes (cache ${cache})`, async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.evaluate(() => { window.__outer = 0; window.keymap.pushLayer('outer', () => { window.__outer++; }); });
    await page.click('#t-row-11 td:nth-child(2)');
    await expect(page.locator('#t-detail-row-11')).toBeVisible();
    await page.click('a[data-pager="next"]');
    await expect(page.locator('#t-row-21')).toBeVisible();
    await back(page, cache);

    const openRows = () => page.locator('tr[id^="t-detail-row-"]:not(.hidden)');
    await expect(openRows()).toHaveCount(0);
    await page.click('#t-row-11 td:nth-child(2)');
    await expect(openRows()).toHaveCount(1);
    await expect(page.locator('#t-detail-row-11')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(openRows()).toHaveCount(0);
    expect(await page.evaluate(() => window.__outer), 'Escape must close the row, not fall through to the outer layer').toBe(0);
  });
}

// Issue #93 (the ~9% flake on the cache-miss spec above). htmx runs htmx.onLoad callbacks in the
// settle phase, defaultSettleDelay (20 ms) after the swap. Back inside that window found the
// paging swap's onLoad still pending, so table-expand still remembered row 11 as open; the cache-miss
// restore swap's own onLoad pass then reopened row 11 on the fresh page 1. A wide settle delay makes
// the window deterministic.
for (const cache of ['hit', 'miss']) {
  test(`Back before the paging swap settles leaves no row open (cache ${cache})`, async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.evaluate(() => { window.htmx.config.defaultSettleDelay = 400; });
    await page.click('#t-row-11 td:nth-child(2)');
    await expect(page.locator('#t-detail-row-11')).toBeVisible();
    await page.click('a[data-pager="next"]');
    await expect(page.locator('#t-row-21')).toBeVisible();
    await back(page, cache);
    await page.waitForTimeout(600); // let the paging swap's delayed settle/onLoad run
    await expect(page.locator('tr[id^="t-detail-row-"]:not(.hidden)')).toHaveCount(0);
  });
}
