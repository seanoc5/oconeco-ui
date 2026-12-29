// Scripts with a load-once guard still set up content that htmx swaps in later (oconeco-ui#335, UI-TPL-07):
// a swapped area's <script> tag no longer re-runs the setup, so the setup hooks htmx's load event.
const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const JS = '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js/';

test('view-prefs-toolbar: a swapped-in filter panel keeps its hidden input in step', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('view-prefs-swap.html', testInfo));
  await page.evaluate((js) => new Promise((resolve) => {
    window.htmx.swap('#main', '<form><details id="fp" data-view-prefs-filter-panel><summary>Filters</summary>x</details>'
      + '<input id="fpi" data-view-prefs-filter-panel-input value="false"></form><script src="' + js + 'view-prefs-toolbar.js"><\/script>', { swapStyle: 'innerHTML' });
    setTimeout(resolve, 50);
  }), JS);
  await page.click('#fp > summary');
  await expect(page.locator('#fpi')).toHaveValue('true');
  await page.click('#fp > summary');
  await expect(page.locator('#fpi')).toHaveValue('false');
});

test('keymap: a <kbd data-keymap-hint> swapped in later shows its binding', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('keymap.html', testInfo));
  await page.evaluate((js) => {
    window.keymap.register({ id: 'swap.hint', scope: 'global', keys: ['g'], label: 'hint', handler: () => {} });
    window.htmx.swap('body', '<kbd id="hint" data-keymap-hint="swap.hint"></kbd><script src="' + js + 'keymap.js"><\/script>', { swapStyle: 'beforeend' });
  }, JS);
  await expect(page.locator('#hint')).toHaveText('G');
});

test('highlight: a page swapped in with ?ocHighlight in the URL is highlighted', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('highlight.html', testInfo));
  await page.evaluate((js) => {
    history.replaceState(history.state, '', location.pathname + location.search + '&ocHighlight=new-btn');
    window.htmx.swap('#late-slot', '<button type="button" id="new-btn">New</button><script src="' + js + 'highlight.js"><\/script>', { swapStyle: 'innerHTML' });
  }, JS);
  await expect(page.locator('#new-btn')).toHaveClass(/oc-highlight/);
  expect(new URL(page.url()).searchParams.has('ocHighlight')).toBe(false);
});
