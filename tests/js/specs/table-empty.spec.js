const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Issue #176, updated by #305 (UI-TBL-10): empty cells are genuinely blank (no — filler);
// real numeric zeroes render muted (~25% opacity); non-zero numbers render at full opacity.
test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-empty.html', testInfo));
});

const opacity = (page, sel) => page.locator(sel).evaluate((el) => parseFloat(getComputedStyle(el).opacity));

test('an empty cell is blank and a zero renders muted at about 25% opacity', async ({ page }) => {
  await expect(page.locator('#empty')).toHaveText('');
  await expect(page.locator('#empty .cell-empty')).toHaveCount(0);
  await expect(page.locator('#zero .cell-empty')).toHaveCount(1);
  expect(await opacity(page, '#zero .cell-empty')).toBeCloseTo(0.25, 2);
});

test('a real number is not muted', async ({ page }) => {
  await expect(page.locator('#real .cell-empty')).toHaveCount(0);
  expect(await opacity(page, '#real span')).toBe(1);
  expect(await page.locator('[title]').count()).toBe(0);
});
