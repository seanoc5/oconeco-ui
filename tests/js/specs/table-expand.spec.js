const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-expand.html', testInfo));
  // The matrix is only worth running if the two projects really load different htmx builds.
  const want = testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
  // htmx.onLoad / DOMContentLoaded binds the rows; wait until the first one is bound.
  await expect(page.locator('#t-row-1')).toHaveAttribute('data-table-expand-bound', 'true');
});

const detail = (page, n) => page.locator(`#t-detail-row-${n}`);
const row = (page, n) => page.locator(`#t-row-${n}`);
const toggle = (page, n) => row(page, n).locator('[data-table-expand-toggle]');

test('toggle button opens then closes a row', async ({ page }) => {
  await expect(detail(page, 1)).toBeHidden();
  await toggle(page, 1).click();
  await expect(detail(page, 1)).toBeVisible();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'true');
  await expect(toggle(page, 1)).toHaveAttribute('aria-expanded', 'true');

  await toggle(page, 1).click();
  await expect(detail(page, 1)).toBeHidden();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
  await expect(toggle(page, 1)).toHaveAttribute('aria-expanded', 'false');
});

test('clicking a plain cell toggles; clicking a link inside the row does not', async ({ page }) => {
  await page.locator('#cell-2').click();
  await expect(detail(page, 2)).toBeVisible();
  await page.locator('#cell-2').click();
  await expect(detail(page, 2)).toBeHidden();

  await page.locator('#link-1').click();
  await expect(detail(page, 1)).toBeHidden();
});

test('only one row is open at a time', async ({ page }) => {
  await toggle(page, 1).click();
  await expect(detail(page, 1)).toBeVisible();

  await toggle(page, 2).click();
  await expect(detail(page, 2)).toBeVisible();
  await expect(detail(page, 1)).toBeHidden();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');

  await toggle(page, 3).click();
  await expect(detail(page, 3)).toBeVisible();
  await expect(detail(page, 2)).toBeHidden();
  await expect(page.locator('tr[id^="t-detail-row-"]:not(.hidden)')).toHaveCount(1);
});

test('e key expands the focused row and collapses it again', async ({ page }) => {
  await row(page, 2).focus();
  await page.keyboard.press('e');
  await expect(detail(page, 2)).toBeVisible();
  // Opening moves focus into the detail's first field after a 50 ms timer; let that land
  // before refocusing the row, or the timer could steal focus after the refocus.
  await expect(page.locator('#field-2')).toBeFocused();
  await row(page, 2).focus();
  await page.keyboard.press('e');
  await expect(detail(page, 2)).toBeHidden();
});

test('j moves the row cursor down and k back up', async ({ page }) => {
  await row(page, 1).focus();
  await page.keyboard.press('j');
  await expect(row(page, 2)).toBeFocused();
  await page.keyboard.press('k');
  await expect(row(page, 1)).toBeFocused();
});

test('e does not toggle while typing in the open row\'s text field', async ({ page }) => {
  await toggle(page, 1).click();
  await page.locator('#field-1').focus();
  await page.keyboard.press('e');
  await expect(detail(page, 1)).toBeVisible();
  await expect(page.locator('#field-1')).toHaveValue('e');
});
