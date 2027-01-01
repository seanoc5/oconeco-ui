const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// oconeco-ui#465: a split row that loads inside a hidden container (an inactive tab, display:none) has no
// handle box, so it was marked stacked and its saved collapse ignored once the container was shown.
// (Chrome still reports boxes for a closed <details>, so the tab panel is the reproducible case.)
test('a saved collapse inside a hidden tab applies when the tab is shown', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1600, height: 800 });
  await page.goto(fixtureUrl('split-in-tab.html', testInfo));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(page.locator('#row')).toHaveAttribute('data-oc-split-stacked', '');
  await page.click('#show');
  await expect(page.locator('#row')).not.toHaveAttribute('data-oc-split-stacked', '');
  await expect(page.locator('#rest')).toBeHidden();
  await expect(page.locator('#handle')).toBeVisible();
  await expect(page.locator('#handle')).toHaveAttribute('aria-expanded', 'false');
  // The first chevron click restores the rail (it used to appear to do nothing).
  await page.click('#chev');
  await expect(page.locator('#row')).toHaveAttribute('data-oc-split-open', 'true');
  await expect(page.locator('#rest')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a row removed while hidden leaves no error when the container is shown later (smoke only: unobserve is not asserted)', async ({ page }, testInfo) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1600, height: 800 });
  await page.goto(fixtureUrl('split-in-tab.html', testInfo));
  await page.evaluate(() => document.getElementById('row').remove());
  await page.click('#show');
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(errors).toEqual([]);
});
