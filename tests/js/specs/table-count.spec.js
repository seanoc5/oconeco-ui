// Filtered item count (issue #102): bottom bar always shows it (0 results too); the top bar shows it
// only from Tailwind's `xl` (1280px) up for a 6-column table (TableModel.topCountMode "xl"), via the
// `hidden xl:inline` classes in oconeco/table.html's pager fragment, with no JS measuring anything.
// The Kotlin test TableCountRenderTest pins the real template's markup; this spec drives that markup
// in a real browser, through an htmx in-place search swap, against all three htmx builds.
//
// Pages are served by page.route() on a fake http origin, like back-restore.spec.js.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const COLS = ['Name', 'A', 'B', 'C', 'D', 'E']; // primary + 5 = 6 content columns

const ROWS = ['alpha', 'beta', 'gamma', 'alphabet', 'delta', 'epsilon', 'alphanumeric'];

function filtered(q) { return ROWS.filter((r) => r.includes(q)); }

// Same classes and structure as oconeco/table.html :: pager for topCountMode "xl".
function pager(position, total, pages) {
  const top = position === 'top';
  if (top && total === 0) return '';
  const countCls = top ? 'hidden xl:inline' : '';
  const body = total === 0
    ? '<span class="font-medium" data-count-empty>0 items</span>'
    : `<span class="${countCls}" data-count-text>Showing <b>1</b>-<b>${total}</b> of <b>${total}</b></span>` +
      `<span class="mx-2 ${countCls}">|</span><span>Page 1 of ${pages}</span>`;
  const barCls = top ? "bar hidden xl:flex" : "bar flex";
  return `<div class="${barCls}" data-bar="${position}"><div data-table-count="${position}">${body}</div></div>`;
}

function wrap(q) {
  const rows = filtered(q);
  const table = rows.length
    ? `<table id="t"><thead><tr>${COLS.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${COLS.map((c, i) => `<td>${i ? c : r}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : '<p class="empty-state">No results.</p>';
  return `<div id="t-wrap">${pager('top', rows.length, 1)}${table}${pager('bottom', rows.length, 1)}</div>`;
}

const PAGE = (q) => `<!doctype html><html><head><meta charset="utf-8"><title>count</title>
<script src="/htmx.js"></script>
<style>.hidden{display:none}@media (min-width:1280px){.xl\\:inline{display:inline}}.bar{padding:4px 8px}.flex{display:flex}@media (min-width:1280px){.xl\\:flex{display:flex}}</style></head>
<body><input id="q" name="q" value="${q}" hx-get="/table" hx-trigger="input changed delay:50ms" hx-target="#t-wrap" hx-swap="outerHTML">
${wrap(q)}</body></html>`;

test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  const htmxJs = fs.readFileSync(path.join(NODE_MODULES, testInfo.project.metadata.htmxDir, 'dist/htmx.js'));
  await page.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    const q = u.searchParams.get('q') || '';
    if (u.pathname === '/htmx.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: htmxJs });
    if (u.pathname === '/table') return route.fulfill({ status: 200, contentType: 'text/html', body: wrap(q) });
    return route.fulfill({ status: 200, contentType: 'text/html', body: PAGE(q) });
  });
});

const top = (page) => page.locator('[data-table-count="top"] [data-count-text]');
const bottom = (page) => page.locator('[data-table-count="bottom"]');

test('top count is visible at 1440px and hidden at 1024px; bottom count is always visible', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`${ORIGIN}/`);
  await expect(top(page)).toBeVisible();
  await expect(top(page)).toContainText('of 7');
  await expect(bottom(page)).toContainText('of 7');

  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(top(page)).toBeHidden();
  await expect(bottom(page)).toBeVisible();
  await expect(page.locator('[data-bar="top"]')).toBeHidden(); // single page: no empty bar below xl
  await expect(bottom(page)).toContainText('of 7');
});

test('both counts follow an htmx search swap', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`${ORIGIN}/`);
  await page.locator('#q').fill('alpha');
  await expect(bottom(page)).toContainText('of 3');
  await expect(top(page)).toContainText('of 3');
  await expect(top(page)).toBeVisible();
});

test('zero results show "0 items" at the bottom', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`${ORIGIN}/`);
  await page.locator('#q').fill('zzz');
  await expect(bottom(page)).toContainText('0 items');
  await expect(page.locator('[data-table-count="top"]')).toHaveCount(0);
  await expect(page.locator('.empty-state')).toBeVisible();
});
