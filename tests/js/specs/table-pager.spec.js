// Pager (issue #193): editable page number, Rows select, [ ] keys. Drives the real keymap.js,
// table-expand.js and view-prefs-toolbar.js against markup shaped like oconeco/table.html :: pager
// (the Kotlin test TablePagerRenderTest pins the real template), with page.route() playing the server
// on a fake http origin, like table-count.spec.js. 120 rows: size 10 = 12 pages.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const TOTAL = 120;

function state(url) {
  const size = parseInt(url.searchParams.get('size') || '10', 10);
  const pages = Math.ceil(TOTAL / size);
  const page = Math.min(Math.max(parseInt(url.searchParams.get('page') || '0', 10), 0), pages - 1);
  return { size, pages, page, inPlace: url.searchParams.get('inplace') !== '0' };
}

function bar(position, s) {
  const attrs = [
    'data-pager-bar', 'class="bar"', `data-pager-position="${position}"`, 'data-table-id="t"',
    `data-page="${s.page + 1}"`, `data-pages="${s.pages}"`, `data-size="${s.size}"`,
    `data-page-href="/t?page=__PAGE__&amp;size=${s.size}${s.inPlace ? '' : '&amp;inplace=0'}"`,
    `data-size-href="/t?page=0&amp;size=__SIZE__${s.inPlace ? '' : '&amp;inplace=0'}"`,
  ];
  if (s.inPlace) attrs.push('data-in-place="true"', 'data-swap-target="#t-wrap"', 'hx-push-url="true"');
  const href = (n) => `/t?page=${n}&size=${s.size}${s.inPlace ? '' : '&inplace=0'}`;
  const link = (name, n, ok) => ok ? `<a data-pager="${name}" href="${href(n)}"${s.inPlace ? ` hx-get="${href(n)}" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true"` : ''}>${name}</a>` : '';
  const nav = link('prev', s.page - 1, s.page > 0) + link('next', s.page + 1, s.page < s.pages - 1);
  const select = position === 'bottom'
    ? `<label class="hidden sm:flex"><span>Rows</span><select data-pager-size>${[10, 20, 50, 100].map((o) => `<option value="${o}"${o === s.size ? ' selected' : ''}>${o}</option>`).join('')}</select></label>`
    : '';
  return `<div ${attrs.join(' ')}><div>Showing ${s.page * s.size + 1}-${Math.min(TOTAL, (s.page + 1) * s.size)} of ${TOTAL}</div>` +
    `<div class="grp">${select}<span>Page</span><input type="text" inputmode="numeric" data-pager-input aria-label="Page number" value="${s.page + 1}"><span>of ${s.pages}</span>${nav}</div></div>`;
}

function wrap(s) {
  const rows = [];
  for (let i = s.page * s.size; i < Math.min(TOTAL, (s.page + 1) * s.size); i++) rows.push(`<tr id="t-row-${i}" tabindex="-1"><td>row ${i + 1}</td></tr>`);
  return `<div id="t-wrap" data-table-wrap>${bar('top', s)}<table id="t" data-table-expand="inline"><tbody>${rows.join('')}</tbody></table>${bar('bottom', s)}</div>`;
}

const PAGE = (s) => `<!doctype html><html><head><meta charset="utf-8"><title>pager</title>
<script src="/htmx.js"></script><script src="/tinykeys.js"></script><script src="/keymap.js"></script>
<script src="/table-expand.js"></script><script src="/view-prefs-toolbar.js"></script>
<style>.hidden{display:none}@media (min-width:640px){.sm\\:flex{display:flex}}.bar,.grp{display:flex;gap:8px}</style></head>
<body><main data-default-table="t">
<form data-view-prefs-source><input type="hidden" name="size" value="${s.size}"><input type="hidden" name="sort" value="name,asc">
<div data-view-prefs-toolbar data-view-key="demo"><span data-view-prefs-status class="hidden"></span></div></form>
<input id="outside" type="text">
${wrap(s)}</main></body></html>`;

let saved;
test.beforeEach(async ({ page }, testInfo) => {
  saved = [];
  page.on('pageerror', (e) => { throw e; });
  const htmxJs = fs.readFileSync(path.join(NODE_MODULES, testInfo.project.metadata.htmxDir, 'dist/htmx.js'));
  const files = {
    '/htmx.js': htmxJs,
    '/tinykeys.js': fs.readFileSync(path.join(NODE_MODULES, 'tinykeys/dist/tinykeys.umd.js')),
    '/keymap.js': fs.readFileSync(path.join(LIB, 'keymap.js')),
    '/table-expand.js': fs.readFileSync(path.join(LIB, 'table-expand.js')),
    '/view-prefs-toolbar.js': fs.readFileSync(path.join(LIB, 'view-prefs-toolbar.js')),
  };
  await page.route(`${ORIGIN}/**`, (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (files[u.pathname]) return route.fulfill({ status: 200, contentType: 'text/javascript', body: files[u.pathname] });
    if (u.pathname.startsWith('/view-prefs/')) {
      saved.push(JSON.parse(req.postData()));
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    const s = state(u);
    if (u.pathname === '/t' && req.headers()['hx-request'] && !req.headers()['hx-history-restore-request']) return route.fulfill({ status: 200, contentType: 'text/html', body: wrap(s) });
    return route.fulfill({ status: 200, contentType: 'text/html', body: PAGE(s) });
  });
});

const input = (page, pos = 'bottom') => page.locator(`[data-pager-position="${pos}"] [data-pager-input]`);
const firstRow = (page) => page.locator('#t tbody tr').first().locator('td');
const go = (page, query = '') => page.goto(`${ORIGIN}/t${query}`);

test.describe('page number box', () => {
  test('typing 5 and Enter lands on page 5, in place, URL pushed', async ({ page }) => {
    await go(page);
    await input(page).fill('5');
    await input(page).press('Enter');
    await expect(firstRow(page)).toHaveText('row 41');
    await expect(input(page)).toHaveValue('5');
    await expect(input(page, 'top')).toHaveValue('5'); // same at the top pager
    expect(new URL(page.url()).searchParams.get('page')).toBe('4');
  });

  test('999 clamps to the last page', async ({ page }) => {
    await go(page);
    await input(page, 'top').fill('999');
    await input(page, 'top').press('Enter');
    await expect(firstRow(page)).toHaveText('row 111');
    await expect(input(page)).toHaveValue('12');
  });

  test('0 clamps to page 1 from a later page', async ({ page }) => {
    await go(page, '?page=3');
    await expect(input(page)).toHaveValue('4');
    await input(page).fill('0');
    await input(page).press('Enter');
    await expect(firstRow(page)).toHaveText('row 1');
  });

  test('a non-number restores the current page and does not navigate', async ({ page }) => {
    await go(page, '?page=2');
    await input(page).fill('abc');
    await input(page).press('Enter');
    await expect(input(page)).toHaveValue('3');
    await expect(firstRow(page)).toHaveText('row 21');
    await input(page).fill('4x');
    await page.locator('#outside').focus(); // blur
    await expect(input(page)).toHaveValue('3');
    await expect(firstRow(page)).toHaveText('row 21');
  });

  test('blur navigates, once', async ({ page }) => {
    await go(page);
    let requests = 0;
    page.on('request', (r) => { if (r.url().includes('/t?page=')) requests++; });
    await input(page).fill('7');
    await page.locator('#outside').focus();
    await expect(firstRow(page)).toHaveText('row 61');
    expect(requests).toBe(1);
  });

  test('the box still works after Back (no stale busy state)', async ({ page }) => {
    await go(page);
    await input(page).fill('5');
    await input(page).press('Enter');
    await expect(firstRow(page)).toHaveText('row 41');
    await page.goBack();
    await expect(firstRow(page)).toHaveText('row 1');
    await input(page).fill('3');
    await input(page).press('Enter');
    await expect(firstRow(page)).toHaveText('row 21');
  });

  test('typing a page then clicking Next goes to the next page once, not the typed one', async ({ page }) => {
    await go(page);
    let requests = 0;
    page.on('request', (r) => { if (r.url().includes('/t?page=')) requests++; });
    await input(page).fill('7');
    await page.locator('[data-pager-position="bottom"] [data-pager="next"]').click();
    await expect(firstRow(page)).toHaveText('row 11');
    expect(requests).toBe(1);
  });

  test('a table that is not in place does a plain GET', async ({ page }) => {
    await go(page, '?inplace=0');
    await input(page).fill('3');
    await input(page).press('Enter');
    await expect(page).toHaveURL(/page=2/);
    await expect(firstRow(page)).toHaveText('row 21');
  });
});

test.describe('Rows select', () => {
  test('changing size resets to page 1 and saves the view pref', async ({ page }) => {
    await go(page, '?page=4');
    await page.locator('[data-pager-size]').selectOption('50');
    await expect(input(page)).toHaveValue('1');
    await expect(page.locator('#t tbody tr')).toHaveCount(50);
    expect(new URL(page.url()).searchParams.get('size')).toBe('50');
    expect(new URL(page.url()).searchParams.get('page')).toBe('0');
    await expect.poll(() => saved.length).toBe(1);
    expect(saved[0].pageSize).toBe(50);
    expect(saved[0].sortBy).toBe('name'); // the rest of the view as shown, same as the Save button
    await expect(page.locator('form [name="size"]')).toHaveValue('50');
  });

  test('hidden below sm', async ({ page }) => {
    await page.setViewportSize({ width: 500, height: 800 });
    await go(page);
    await expect(page.locator('[data-pager-size]')).toBeHidden();
    await page.setViewportSize({ width: 900, height: 800 });
    await expect(page.locator('[data-pager-size]')).toBeVisible();
  });
});

test.describe('[ ] keys', () => {
  test('] and [ page the default table', async ({ page }) => {
    await go(page, '?page=4');
    await page.keyboard.press(']');
    await expect(firstRow(page)).toHaveText('row 51');
    await page.keyboard.press('[');
    await expect(firstRow(page)).toHaveText('row 41');
  });

  test('[ on page 1 does nothing', async ({ page }) => {
    await go(page);
    await page.keyboard.press('[');
    await expect(firstRow(page)).toHaveText('row 1');
    expect(new URL(page.url()).searchParams.get('page')).toBeNull();
  });

  test('keys do nothing while typing in an input', async ({ page }) => {
    await go(page);
    await page.locator('#outside').focus();
    await page.keyboard.type(']');
    await expect(page.locator('#outside')).toHaveValue(']');
    await input(page).focus();
    await page.keyboard.type(']');
    await expect(firstRow(page)).toHaveText('row 1');
    expect(new URL(page.url()).searchParams.get('page')).toBeNull();
  });

  test('the ? overlay lists the pager keys under Table', async ({ page }) => {
    await go(page);
    await page.keyboard.press('Shift+?');
    const overlay = page.locator('body');
    for (const label of ['Previous page', 'Next page']) {
      await expect(overlay).toContainText(label);
    }
  });
});
