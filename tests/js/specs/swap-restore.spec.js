// A restored filter panel is set up again (oconeco-ui#335, round 3). htmx's history cache stores the page as an
// HTML string, so anything a script wrote into an attribute comes back on a NEW element that no listener is
// attached to. view-prefs-toolbar.js used to decide "already set up" from such an attribute
// (data-view-prefs-panel-bound), so a restored filter panel was left dead. (The Ask page's own restore problem
// is tracked in issue #391.)
//
// Two ways in: (a) the string round trip itself (save #main's innerHTML, swap other content in,
// swap the saved string back), and (b) a real htmx Back on a fake http origin (history restore needs a real
// origin, not file://), as back-restore.spec.js does.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { fixtureUrl, swapIn, stubFrag } = require('./helpers');

const ORIGIN = 'http://app.test';
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const JS = '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js/';
const read = (p) => fs.readFileSync(p);

let pageErrors;
test.beforeEach(async ({ page }) => {
  await stubFrag(page);
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const PANEL = '<form><details id="fp" data-view-prefs-filter-panel><summary>Filters</summary>x</details>'
  + '<input id="fpi" data-view-prefs-filter-panel-input value="false"></form>';

// Fake app: /filters is a full page (htmx in <head>, widget script at the end of <main>);
// /other is the fragment the link swaps in with a pushed URL, so Back has something to restore.
async function serve(page, htmxDir) {
  const htmxJs = read(path.join(NODE_MODULES, htmxDir, 'dist/htmx.js'));
  await page.route(`${ORIGIN}/**`, (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const ok = (body, type) => route.fulfill({ status: 200, contentType: type, body, headers: { 'cache-control': 'no-store' } });
    if (u.pathname === '/htmx.js') return ok(htmxJs, 'text/javascript');
    if (u.pathname.startsWith('/oconeco/js/')) return ok(read(path.join(LIB, path.basename(u.pathname))), 'text/javascript');
    if (u.pathname === '/other') return ok('<p id="other">other page</p>', 'text/html');
    if (u.pathname === '/filters') {
      const body = PANEL + '<script src="/oconeco/js/view-prefs-toolbar.js"></script>';
      return ok('<!doctype html><html><head><title>t</title><script src="/htmx.js"></script></head><body>'
        + '<a id="go" href="/other" hx-get="/other" hx-target="#main" hx-push-url="true">other</a><main id="main">' + body + '</main></body></html>', 'text/html');
    }
    return route.fulfill({ status: 404, body: 'nope' });
  });
}

// swapIn, then wait for htmx to settle: htmx fires htmx:load (what sets widgets up) on settle, after the swap.
async function swapSettled(page, target, html) {
  await page.evaluate(() => { window.__settled = new Promise((r) => document.body.addEventListener('htmx:afterSettle', r, { once: true })); });
  await swapIn(page, target, html);
  await page.evaluate(() => window.__settled);
}

async function back(page) {
  await page.evaluate(() => new Promise((resolve) => {
    document.body.addEventListener('htmx:historyRestore', () => resolve(), { once: true });
    history.back();
  }));
}

test.describe('filter panel (view-prefs-toolbar.js)', () => {
  test('after the saved page is swapped back in, opening the panel updates its hidden input', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('view-prefs-swap.html', testInfo));
    await swapIn(page, '#main', PANEL + '<script src="' + JS + 'view-prefs-toolbar.js"></script>');
    await expect(page.locator('#fp')).toHaveAttribute('data-view-prefs-panel-bound', ''); // set up while live
    const saved = await page.evaluate(() => document.getElementById('main').innerHTML); // what htmx's history cache stores
    await swapSettled(page, '#main', '<p id="other">other</p>');
    await swapSettled(page, '#main', saved);
    await page.click('#fp > summary');
    await expect(page.locator('#fpi')).toHaveValue('true');
    await page.click('#fp > summary');
    await expect(page.locator('#fpi')).toHaveValue('false');
  });

  test('after a real Back, opening the panel updates its hidden input', async ({ page }, testInfo) => {
    await serve(page, testInfo.project.metadata.htmxDir);
    await page.goto(ORIGIN + '/filters');
    await expect(page.locator('#fp')).toHaveAttribute('data-view-prefs-panel-bound', '');
    await page.click('#go');
    await expect(page.locator('#other')).toBeAttached();
    await back(page);
    await expect(page.locator('#fp')).toBeAttached();
    await page.click('#fp > summary');
    await expect(page.locator('#fpi')).toHaveValue('true');
  });

  test('a live panel set up twice still toggles once per change', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('view-prefs-swap.html', testInfo));
    await swapIn(page, '#main', PANEL + '<script src="' + JS + 'view-prefs-toolbar.js"></script>');
    await expect(page.locator('#fp')).toHaveAttribute('data-view-prefs-panel-bound', '');
    await page.evaluate(() => {
      const fp = document.getElementById('fp');
      window.__writes = 0; // each toggle handler run looks the input up once
      const form = fp.closest('form');
      const find = form.querySelector.bind(form);
      form.querySelector = (sel) => { if (/filter-panel-input/.test(sel)) window.__writes++; return find(sel); };
      fp.dispatchEvent(new CustomEvent('htmx:load', { bubbles: true, detail: { elt: fp } }));
      document.dispatchEvent(new CustomEvent('htmx:load', { detail: { elt: document.body } }));
    });
    await page.click('#fp > summary');
    await expect(page.locator('#fpi')).toHaveValue('true');
    expect(await page.evaluate(() => window.__writes)).toBe(1);
  });
});
