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
  await page.keyboard.press('Escape');
  await expect(page.locator('#forums-colhelp-owner')).toBeHidden();
});
