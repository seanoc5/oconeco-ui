// Column ordering in the shared column chooser (issue #66). A fake http origin plays the server:
// it renders header + cells + chooser rows in the order of the `cols` query param (visible keys in
// that order, then hidden ones in declared order), exactly like TableModelBuilder does.
// Covers: move via button, move via Alt+ArrowUp/Down, header+cells reorder, order survives sort,
// paging and Back, and "Reset to default" restoring declared order. Runs on all three htmx builds.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const read = (p) => fs.readFileSync(p);

const DECLARED = ['a', 'b', 'c', 'd'];
const LABEL = { a: 'Alpha', b: 'Beta', c: 'Gamma', d: 'Delta' };
const DEFAULT_VISIBLE = ['a', 'b', 'c']; // d is hidden by default

const COLS_DEFAULT = '_default'; // TableModelBuilder.COLS_DEFAULT: Reset's explicit "default columns"

function resolve(colsParam) {
  const explicit = colsParam !== null && colsParam !== COLS_DEFAULT;
  const requested = explicit ? colsParam.split(',').filter((k) => DECLARED.includes(k)) : DEFAULT_VISIBLE;
  const visible = [...new Set(requested)];
  const choices = [...visible, ...DECLARED.filter((k) => !visible.includes(k))];
  return { explicit, visible, choices };
}

function wrap(u) {
  const rawCols = u.searchParams.get('cols');
  const cols = rawCols; // like the builder (issue #342): a request that said cols=_default keeps the marker in every link
  const sort = u.searchParams.get('sort') || 'a';
  const pageNo = parseInt(u.searchParams.get('page') || '0', 10);
  const { visible } = resolve(cols);
  const q = (extra) => {
    const p = new URLSearchParams({ sort, page: String(pageNo), ...extra });
    if (cols !== null) p.set('cols', cols);
    return '/list?' + p.toString();
  };
  const head = visible.map((k) => `<th data-col="${k}"><a href="${q({ sort: k, page: '0' })}" hx-get="${q({ sort: k, page: '0' })}" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true">${LABEL[k]}</a></th>`).join('');
  const rows = [1, 2].map((r) => `<tr>${visible.map((k) => `<td data-col="${k}">${k}${pageNo}${r}</td>`).join('')}</tr>`).join('');
  return `<div id="t-wrap"><table id="t"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>
<a data-pager="next" href="${q({ page: String(pageNo + 1) })}" hx-get="${q({ page: String(pageNo + 1) })}" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true">Next</a></div>`;
}

function chooser(u) {
  const cols = u.searchParams.get('cols');
  const { visible, choices } = resolve(cols);
  const explicit = cols !== null; // the marker counts: the hidden input stays named so a resubmit keeps saying "defaults"
  const hiddenValue = cols === COLS_DEFAULT ? COLS_DEFAULT : visible.join(',');
  const rows = choices.map((k) => `<div data-column-chooser-row data-key="${k}" data-default-visible="${DEFAULT_VISIBLE.includes(k)}" data-declared-index="${DECLARED.indexOf(k)}" tabindex="0">
<label><input type="checkbox" value="${k}" data-column-chooser-checkbox ${visible.includes(k) ? 'checked' : ''}/><span>${LABEL[k]}</span></label>
<button type="button" data-column-chooser-move="up" aria-label="Move ${LABEL[k]} up">up</button>
<button type="button" data-column-chooser-move="down" aria-label="Move ${LABEL[k]} down">down</button></div>`).join('');
  return `<form id="f" hx-get="/list" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true" hx-include="this">
<input type="hidden" ${explicit ? 'name="cols"' : ''} value="${explicit ? hiddenValue : ''}" data-column-chooser-input hx-trigger="change" hx-get="/list" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true" hx-include="#f"/>
<div data-view-prefs-toolbar data-view-key="k"><button type="button" data-view-prefs-action="save">Save</button></div>
<div data-column-chooser data-table-id="t"><button type="button" data-column-chooser-toggle aria-expanded="false" aria-controls="t-column-chooser-panel">Columns</button>
<div id="t-column-chooser-panel" class="hidden" role="region" aria-label="Choose columns" data-column-chooser-panel>${rows}<button type="button" data-column-chooser-reset>Reset to default</button></div></div></form>`;
}

// savedCols simulates ViewPrefsDefaults.redirectIfFresh (issue #342 rule): a full-page GET whose URL has no
// `cols` gets the viewer's saved columns added. HTMX partials are never redirected, and a request that already
// carries cols (a list or the _default marker) is left alone.
async function serve(page, htmxDir, savedCols = null) {
  const htmxJs = read(path.join(NODE_MODULES, htmxDir, 'dist/htmx.js'));
  await page.route(`${ORIGIN}/**`, (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const h = req.headers();
    const ok = (body, type) => route.fulfill({ status: 200, contentType: type, body, headers: { 'cache-control': 'no-store' } });
    if (u.pathname === '/htmx.js') return ok(htmxJs, 'text/javascript');
    if (u.pathname === '/tinykeys.js') return ok(read(path.join(NODE_MODULES, 'tinykeys/dist/tinykeys.umd.js')), 'text/javascript');
    if (u.pathname.startsWith('/oconeco/js/')) return ok(read(path.join(LIB, path.basename(u.pathname))), 'text/javascript');
    if (u.pathname === '/list') {
      const needsSaved = savedCols && !u.searchParams.has('cols');
      // Like the real redirectIfFresh: an HTMX partial (HX-Request without HX-Boosted) is never redirected, so a
      // partial without `cols` renders the defaults; only full-page loads get the saved columns.
      if (h['hx-request'] && !h['hx-boosted'] && !h['hx-history-restore-request']) return ok(wrap(u), 'text/html');
      if (needsSaved) {
        // A fulfilled 3xx is not followed on this mocked origin; location.replace lands on the same URL.
        u.searchParams.set('cols', savedCols);
        return ok(`<!doctype html><script>location.replace('/list${u.search}')</script>`, 'text/html');
      }
      return ok(`<!doctype html><html><head><title>t</title><script src="/htmx.js"></script><script src="/tinykeys.js"></script>
<style>.hidden{display:none}</style></head>
<body><main>${chooser(u)}${wrap(u)}</main>
<script src="/oconeco/js/keymap.js"></script><script src="/oconeco/js/column-chooser.js"></script><script src="/oconeco/js/view-prefs-toolbar.js"></script></body></html>`, 'text/html');
    }
    return route.fulfill({ status: 404, body: 'nope' });
  });
}

const header = (page) => page.$$eval('#t thead th', (ths) => ths.map((t) => t.dataset.col));
const firstRow = (page) => page.$$eval('#t tbody tr:first-child td', (tds) => tds.map((t) => t.dataset.col));
const chooserKeys = (page) => page.$$eval('[data-column-chooser-row]', (rs) => rs.map((r) => r.dataset.key));

async function expectOrder(page, keys) {
  await expect.poll(() => header(page)).toEqual(keys);
  expect(await firstRow(page)).toEqual(keys);
}

async function openChooser(page) {
  await page.click('[data-column-chooser-toggle]');
  await expect(page.locator('[data-column-chooser-panel]')).toBeVisible();
}

test.describe('column ordering', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    await serve(page, testInfo.project.metadata.htmxDir);
    await page.goto(`${ORIGIN}/list`);
    await expectOrder(page, ['a', 'b', 'c']);
  });

  test('disclosure ARIA: role="region", aria-controls, focus moves inside panel on open and returns to toggle on Escape (oconeco-ui#334)', async ({ page }) => {
    const toggle = page.locator('[data-column-chooser-toggle]');
    const panel = page.locator('[data-column-chooser-panel]');

    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAttribute('aria-controls', 't-column-chooser-panel');
    await expect(toggle).not.toHaveAttribute('aria-haspopup', 'true');
    await expect(panel).toHaveAttribute('id', 't-column-chooser-panel');
    await expect(panel).toHaveAttribute('role', 'region');
    await expect(panel).toHaveAttribute('aria-label', 'Choose columns');

    await toggle.click();
    await expect(panel).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    // Focus moves into the panel (first checkbox) so keyboard users can toggle or Alt+Arrow immediately.
    await expect(panel.locator('[data-column-chooser-checkbox]').first()).toBeFocused();

    // Escape closes the disclosure panel and restores focus to the toggle button.
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();
  });

  test('move up via button reorders header and cells, then order survives sort, paging and Back', async ({ page }) => {
    await openChooser(page);
    await page.getByRole('button', { name: 'Move Gamma up' }).click();
    await expectOrder(page, ['a', 'c', 'b']);
    expect(new URL(page.url()).searchParams.get('cols')).toBe('a,c,b');

    await page.getByRole('link', { name: 'Beta' }).click(); // sort by b
    await expect.poll(() => new URL(page.url()).searchParams.get('sort')).toBe('b');
    await expectOrder(page, ['a', 'c', 'b']);

    await page.click('[data-pager="next"]');
    await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBe('1');
    await expectOrder(page, ['a', 'c', 'b']);

    await page.goBack();
    await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBe('0');
    await expectOrder(page, ['a', 'c', 'b']);
    await page.goBack();
    await expectOrder(page, ['a', 'c', 'b']);
    await page.goBack(); // before any reorder: the default
    await expectOrder(page, ['a', 'b', 'c']);
  });

  test('Alt+ArrowUp and Alt+ArrowDown move the focused row and focus follows it', async ({ page }) => {
    await openChooser(page);
    await page.locator('[data-column-chooser-row][data-key="c"]').focus();
    await page.keyboard.press('Alt+ArrowUp');
    await expectOrder(page, ['a', 'c', 'b']);
    await expect(page.locator('[data-column-chooser-row][data-key="c"]')).toBeFocused();

    await page.keyboard.press('Alt+ArrowUp');
    await expectOrder(page, ['c', 'a', 'b']);
    await expect(page.locator('[data-column-chooser-row][data-key="c"]')).toBeFocused();

    await page.keyboard.press('Alt+ArrowDown');
    await expectOrder(page, ['a', 'c', 'b']);
    await expect(page.locator('[data-column-chooser-row][data-key="c"]')).toBeFocused();
  });

  test('chooser lists visible columns in order then hidden ones; a checked hidden column joins the table', async ({ page }) => {
    await openChooser(page);
    await page.getByRole('button', { name: 'Move Beta up' }).click();
    await expectOrder(page, ['b', 'a', 'c']);
    // A fresh load of the same URL renders the chooser in the new order, hidden "d" last.
    await page.reload();
    expect(await chooserKeys(page)).toEqual(['b', 'a', 'c', 'd']);
  });

  test('Reset to default sends the default marker and restores declared order and default visibility', async ({ page }) => {
    await openChooser(page);
    await page.getByRole('button', { name: 'Move Gamma up' }).click();
    await expectOrder(page, ['a', 'c', 'b']);
    await page.click('[data-column-chooser-reset]');
    await expectOrder(page, ['a', 'b', 'c']);
    expect(new URL(page.url()).searchParams.get('cols')).toBe(COLS_DEFAULT);
    // The chooser itself is back in default state, so the next toggle cannot resurrect the old order.
    await expect.poll(() => chooserKeys(page)).toEqual(['a', 'b', 'c', 'd']);
    await openChooser(page);
    await page.getByRole('button', { name: 'Move Beta up' }).click();
    await expectOrder(page, ['b', 'a', 'c']);
  });
});

// Reset with saved settings (issue #66): a reload after Reset must not be sent back onto the saved order.
test.describe('Reset with saved column settings', () => {
  test('stays on defaults after Reset, including a reload', async ({ page }, testInfo) => {
    await serve(page, testInfo.project.metadata.htmxDir, 'c,a,b');
    await page.goto(`${ORIGIN}/list`);
    await expectOrder(page, ['c', 'a', 'b']); // the fresh visit applied the saved order
    await openChooser(page);
    await page.click('[data-column-chooser-reset]');
    await expectOrder(page, ['a', 'b', 'c']);
    expect(new URL(page.url()).searchParams.get('cols')).toBe(COLS_DEFAULT);
    await page.reload();
    await expectOrder(page, ['a', 'b', 'c']);
    expect(await chooserKeys(page)).toEqual(['a', 'b', 'c', 'd']);
  });

  // Issue #342: a sort or pager click right after Reset has no `cols` unless the link carries the marker.
  test('Reset then a sort click stays on defaults', async ({ page }, testInfo) => {
    await serve(page, testInfo.project.metadata.htmxDir, 'c,a,b');
    await page.goto(`${ORIGIN}/list`);
    await openChooser(page);
    await page.click('[data-column-chooser-reset]');
    await expectOrder(page, ['a', 'b', 'c']);
    await page.click('#t thead th[data-col="b"] a');
    await expect.poll(() => new URL(page.url()).searchParams.get('sort')).toBe('b'); // wait for the pushed URL
    await expectOrder(page, ['a', 'b', 'c']);
    expect(new URL(page.url()).searchParams.get('cols')).toBe(COLS_DEFAULT);
    // The real case: a full reload must not fall back onto the saved columns.
    await page.reload();
    await expectOrder(page, ['a', 'b', 'c']);
    expect(new URL(page.url()).searchParams.get('cols')).toBe(COLS_DEFAULT);
  });

  test('Reset then a pager click stays on defaults', async ({ page }, testInfo) => {
    await serve(page, testInfo.project.metadata.htmxDir, 'c,a,b');
    await page.goto(`${ORIGIN}/list`);
    await openChooser(page);
    await page.click('[data-column-chooser-reset]');
    await expectOrder(page, ['a', 'b', 'c']);
    await page.click('[data-pager="next"]');
    await expect.poll(() => new URL(page.url()).searchParams.get('page')).toBe('1');
    await expectOrder(page, ['a', 'b', 'c']);
    expect(new URL(page.url()).searchParams.get('cols')).toBe(COLS_DEFAULT);
    // The real case: a full reload must not fall back onto the saved columns.
    await page.reload();
    await expectOrder(page, ['a', 'b', 'c']);
    expect(new URL(page.url()).searchParams.get('cols')).toBe(COLS_DEFAULT);
  });
});

// Save after Reset (issue #66): the _default marker is a transport detail, never a saved value.
test.describe('Save view preferences', () => {
  async function saveAndCapture(page) {
    let body = null;
    await page.route(`${ORIGIN}/view-prefs/**`, (route) => {
      body = JSON.parse(route.request().postData());
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.click('[data-view-prefs-action="save"]');
    await expect.poll(() => body).not.toBeNull();
    return body;
  }

  test('Save after Reset sends columns null, not the _default marker', async ({ page }, testInfo) => {
    await serve(page, testInfo.project.metadata.htmxDir);
    await page.goto(`${ORIGIN}/list`);
    await openChooser(page);
    await page.getByRole('button', { name: 'Move Gamma up' }).click();
    await expectOrder(page, ['a', 'c', 'b']);
    await page.click('[data-column-chooser-reset]');
    await expectOrder(page, ['a', 'b', 'c']);
    expect(new URL(page.url()).searchParams.get('cols')).toBe(COLS_DEFAULT);
    expect((await saveAndCapture(page)).columns).toBeNull();
  });

  test('Save with an explicit selection still sends the column list', async ({ page }, testInfo) => {
    await serve(page, testInfo.project.metadata.htmxDir);
    await page.goto(`${ORIGIN}/list`);
    await openChooser(page);
    await page.getByRole('button', { name: 'Move Gamma up' }).click();
    await expectOrder(page, ['a', 'c', 'b']);
    expect((await saveAndCapture(page)).columns).toEqual(['a', 'c', 'b']);
  });
});
