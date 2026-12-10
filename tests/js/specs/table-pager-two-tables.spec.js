// Pager [ ] keys across two in-place tables (issue #193, coordinator review of PR #215): after the swap
// replaces the focused row, the next ] must still page the SAME table, not the default or nothing.
// Same harness as table-pager.spec.js: real htmx/keymap/table-expand, page.route() as the server.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const TOTAL = 60, SIZE = 10, PAGES = 6;

const pageOf = (url) => Math.min(Math.max(parseInt(url.searchParams.get('page') || '0', 10), 0), PAGES - 1);

function wrap(id, p) {
  const q = (n) => `/${id}?page=${n}`;
  const attrs = `data-pager-bar data-table-id="${id}" data-page="${p + 1}" data-pages="${PAGES}" data-page-href="${q('__PAGE__')}" data-in-place="true" data-swap-target="#${id}-wrap"`;
  const rows = [];
  for (let i = p * SIZE; i < (p + 1) * SIZE; i++) rows.push(`<tr id="${id}-row-${i}" tabindex="-1"><td>${id} row ${i + 1}</td></tr>`);
  const link = (n, label) => `<a data-pager="${label}" href="${q(n)}" hx-get="${q(n)}" hx-target="#${id}-wrap" hx-swap="outerHTML">${label}</a>`;
  return `<div id="${id}-wrap" data-table-wrap><div ${attrs}>Page ${p + 1} ${link(Math.min(p + 1, PAGES - 1), 'next')}</div><table id="${id}" data-table-expand="inline"><tbody>${rows.join('')}</tbody></table></div>`;
}

const PAGE = (a, b) => `<!doctype html><html><head><meta charset="utf-8"><title>two</title>
<script src="/htmx.js"></script><script src="/tinykeys.js"></script><script src="/keymap.js"></script>
<script src="/table-expand.js"></script></head>
<body><main data-default-table="a">${wrap('a', a)}${wrap('b', b)}</main></body></html>`;

test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  const files = {
    '/htmx.js': fs.readFileSync(path.join(NODE_MODULES, testInfo.project.metadata.htmxDir, 'dist/htmx.js')),
    '/tinykeys.js': fs.readFileSync(path.join(NODE_MODULES, 'tinykeys/dist/tinykeys.umd.js')),
    '/keymap.js': fs.readFileSync(path.join(LIB, 'keymap.js')),
    '/table-expand.js': fs.readFileSync(path.join(LIB, 'table-expand.js')),
  };
  await page.route(`${ORIGIN}/**`, (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (files[u.pathname]) return route.fulfill({ status: 200, contentType: 'text/javascript', body: files[u.pathname] });
    const id = u.pathname.slice(1);
    if ((id === 'a' || id === 'b') && req.headers()['hx-request']) return route.fulfill({ status: 200, contentType: 'text/html', body: wrap(id, pageOf(u)) });
    return route.fulfill({ status: 200, contentType: 'text/html', body: PAGE(0, 0) });
  });
});

const shown = (page, id) => page.locator(`#${id} tbody tr`).first().locator('td');

test('] twice in the second table pages the second table to page 3 and leaves the first alone', async ({ page }) => {
  await page.goto(`${ORIGIN}/`);
  await page.locator('#b-row-1').focus();
  await page.keyboard.press(']');
  await expect(shown(page, 'b')).toHaveText('b row 11');
  // Focus came back to the same row index of the new page, so the next ] stays in table b.
  // Focus is restored on htmx:afterSettle, after the swapped text is already visible: wait, don't sample once.
  await expect(page.locator('#b-row-11')).toBeFocused();
  await page.keyboard.press(']');
  await expect(shown(page, 'b')).toHaveText('b row 21');
  await expect(page.locator('#b-wrap [data-pager-bar]')).toHaveAttribute('data-page', '3');
  await expect(page.locator('#a-wrap [data-pager-bar]')).toHaveAttribute('data-page', '1');
  await expect(shown(page, 'a')).toHaveText('a row 1');
});

test('with focus lost after a swap, ] still pages the table that was last paged', async ({ page }) => {
  await page.goto(`${ORIGIN}/`);
  await page.locator('#b-row-0').focus();
  await page.keyboard.press(']');
  await expect(shown(page, 'b')).toHaveText('b row 11');
  await page.evaluate(() => document.activeElement.blur());
  await page.keyboard.press(']');
  await expect(shown(page, 'b')).toHaveText('b row 21');
  await expect(page.locator('#a-wrap [data-pager-bar]')).toHaveAttribute('data-page', '1');
});

test('after clicking Next in the second table with the mouse, ] pages that table, not the default', async ({ page }) => {
  await page.goto(`${ORIGIN}/`);
  await page.locator('#b-wrap a[data-pager="next"]').click();
  await expect(shown(page, 'b')).toHaveText('b row 11');
  await page.keyboard.press(']');
  await expect(shown(page, 'b')).toHaveText('b row 21');
  await expect(page.locator('#b-wrap [data-pager-bar]')).toHaveAttribute('data-page', '3');
  await expect(page.locator('#a-wrap [data-pager-bar]')).toHaveAttribute('data-page', '1');
  await expect(shown(page, 'a')).toHaveText('a row 1');
});
