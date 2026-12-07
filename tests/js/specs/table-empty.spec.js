const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Issue #176: an empty cell (—) and a numeric zero render muted (~25% opacity); real numbers do not.
test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-empty.html', testInfo));
});

const opacity = (page, sel) => page.locator(sel).evaluate((el) => parseFloat(getComputedStyle(el).opacity));

test('a dash and a zero carry cell-empty and render at about 25% opacity', async ({ page }) => {
  await expect(page.locator('#empty .cell-empty')).toHaveCount(1);
  await expect(page.locator('#zero .cell-empty')).toHaveCount(1);
  expect(await opacity(page, '#empty .cell-empty')).toBeCloseTo(0.25, 2);
  expect(await opacity(page, '#zero .cell-empty')).toBeCloseTo(0.25, 2);
});

test('a real number is not muted', async ({ page }) => {
  await expect(page.locator('#real .cell-empty')).toHaveCount(0);
  expect(await opacity(page, '#real span')).toBe(1);
});
