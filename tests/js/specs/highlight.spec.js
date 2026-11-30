const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// highlight.js (corpusminder#3408): ?ocHighlight=<id> reveals the menu entry, outlines the target
// for ~5 s and strips the param; a missing target shows the remembered "requires" hint instead.
let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const go = (page, testInfo, extra) => page.goto(fixtureUrl('highlight.html', testInfo) + extra);

test('outlines the target, focuses it, opens the menu group and strips the param', async ({ page }, testInfo) => {
  await go(page, testInfo, '&ocHighlight=go-btn');
  await expect(page.locator('#go-btn')).toHaveClass(/oc-highlight/);
  await expect(page.locator('#go-btn')).toBeFocused();
  await expect(page.locator('#go-btn')).toBeInViewport();
  await expect(page.locator('#group')).toHaveAttribute('open', '');
  await expect(page.locator('#self-link')).toHaveAttribute('aria-current', 'page');
  expect(new URL(page.url()).searchParams.has('ocHighlight')).toBe(false);
  expect(new URL(page.url()).searchParams.get('htmx')).toBeTruthy(); // other params kept
  await expect(page.locator('#go-btn')).not.toHaveClass(/oc-highlight/, { timeout: 7000 });
  expect(await page.evaluate(() => window.__completeClicks)).toBe(0);
});

test('waits for a target that an HTMX panel adds late', async ({ page }, testInfo) => {
  await go(page, testInfo, '&late=1&ocHighlight=late-btn');
  await expect(page.locator('#late-btn')).toHaveClass(/oc-highlight/);
});

test('a hidden or missing target shows the remembered hint, once', async ({ page }, testInfo) => {
  await go(page, testInfo, '');
  await page.evaluate(() => window.ocHighlight.rememberHint('hidden-btn', 'Select a node first'));
  await go(page, testInfo, '&ocHighlight=hidden-btn');
  await expect(page.locator('.oc-highlight-note')).toHaveText('Select a node first', { timeout: 5000 });
  await expect(page.locator('#hidden-btn')).not.toHaveClass(/oc-highlight/);
  expect(await page.evaluate(() => sessionStorage.getItem('oconeco.highlight.hint'))).toBeNull();
});

test('with no hint a missing target gets the default note', async ({ page }, testInfo) => {
  await go(page, testInfo, '&ocHighlight=nope');
  await expect(page.locator('.oc-highlight-note')).toContainText('not showing on this page', { timeout: 5000 });
});

test('Focused menu without the entry: clicks Complete once, then marks the entry', async ({ page }, testInfo) => {
  await go(page, testInfo, '&menu=focused&ocHighlight=go-btn');
  await expect(page.locator('#self-link')).toHaveAttribute('aria-current', 'page');
  expect(await page.evaluate(() => window.__completeClicks)).toBe(1);
});

test('reduced motion: static outline, no animation', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await go(page, testInfo, '&ocHighlight=go-btn');
  await expect(page.locator('#go-btn')).toHaveClass(/oc-highlight/);
  expect(await page.locator('#go-btn').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});

test('no param: nothing happens', async ({ page }, testInfo) => {
  await go(page, testInfo, '');
  await page.waitForTimeout(300);
  await expect(page.locator('.oc-highlight')).toHaveCount(0);
  await expect(page.locator('#self-link')).not.toHaveAttribute('aria-current', 'page');
});
