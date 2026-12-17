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

test('quick filter hides non-matching rows and empty panels, and shows empty notice', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('settings.html', testInfo));
  await expect(page.locator('#settings-chain')).toBeVisible();
  await expect(page.locator('#settings-attachments')).toBeVisible();
  await expect(page.locator('#empty-note')).toBeHidden();

  await page.fill('#filter', 'attachments');
  await expect(page.locator('#settings-chain')).toBeHidden();
  await expect(page.locator('#settings-attachments')).toBeVisible();
  await expect(page.locator('#empty-note')).toBeHidden();

  await page.fill('#filter', 'does-not-exist');
  await expect(page.locator('#settings-chain')).toBeHidden();
  await expect(page.locator('#settings-attachments')).toBeHidden();
  await expect(page.locator('#empty-note')).toBeVisible();

  await page.fill('#filter', '');
  await expect(page.locator('#settings-chain')).toBeVisible();
  await expect(page.locator('#settings-attachments')).toBeVisible();
  await expect(page.locator('#empty-note')).toBeHidden();
});

test('override counter updates live when a row is swapped in place', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('settings.html', testInfo));
  await expect(page.locator('#override-count')).toHaveText('1');

  await page.evaluate(() => {
    const row = document.querySelector('[data-setting-key="samgov.attachments.max-age-days"]');
    row.outerHTML = '<div data-setting-row data-setting-key="samgov.attachments.max-age-days" data-setting-overridden="true" class="oc-setting-row">Max age days</div>';
  });
  await expect(page.locator('#override-count')).toHaveText('2');

  await page.evaluate(() => {
    const row = document.querySelector('[data-setting-key="samgov.extract.enabled"]');
    row.outerHTML = '<div data-setting-row data-setting-key="samgov.extract.enabled" class="oc-setting-row">Daily extract</div>';
  });
  await expect(page.locator('#override-count')).toHaveText('1');
});

test('boolean state pill hover card opens on keyboard i when focused', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('settings.html', testInfo));
  await page.focus('#pill-extract');
  await page.keyboard.press('i');
  await expect(page.locator('#tip-extract')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#tip-extract')).toBeHidden();
});
