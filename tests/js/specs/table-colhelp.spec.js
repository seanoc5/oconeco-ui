const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Issue #176: column-header help cards open by keyboard (focus the trigger, press i), not only hover.
test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-colhelp.html', testInfo));
  await expect(page.locator('#sortable-link')).toHaveAttribute('data-hover-card-bound', 'true');
});

test('focus + i on a sortable header link opens its help card', async ({ page }) => {
  await page.locator('#sortable-link').focus();
  await page.keyboard.press('i');
  await expect(page.locator('#forums-colhelp-docs')).toBeVisible();
  await expect(page.locator('#forums-colhelp-docs')).toContainText('Documents in this forum');
});

test('focus + i on a non-sortable header label opens its help card', async ({ page }) => {
  await page.locator('#plain-label').focus();
  await page.keyboard.press('i');
  await expect(page.locator('#forums-colhelp-owner')).toBeVisible();
  await expect(page.locator('#forums-colhelp-owner')).toHaveAttribute('role', 'tooltip');
  await page.keyboard.press('Escape');
  await expect(page.locator('#forums-colhelp-owner')).toBeHidden();
});

test('column header hover card with interactive link uses role="group" and keeps link reachable (oconeco-ui#334)', async ({ page }) => {
  const card = page.locator('#forums-colhelp-guide');
  await expect(card).toHaveAttribute('role', 'group');
  await expect(card).not.toHaveAttribute('role', 'tooltip');
  await page.locator('#linked-label').focus();
  await page.keyboard.press('i');
  await expect(card).toBeVisible();
  await page.locator('#colhelp-guide-link').focus();
  await expect(page.locator('#colhelp-guide-link')).toBeFocused();
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});
