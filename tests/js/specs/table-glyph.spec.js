const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Issue #179: glyph cells and the stacked date cell show their label / full date in a hover card, never title=.
test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-glyph.html', testInfo));
  await expect(page.locator('#glyph')).toHaveAttribute('data-hover-card-bound', 'true');
});

test('hovering a glyph opens a hover card with the label, and there is no title attribute', async ({ page }) => {
  await expect(page.locator('#glyph-card-1')).toBeHidden();
  await page.locator('#glyph').hover();
  await expect(page.locator('#glyph-card-1')).toBeVisible();
  await expect(page.locator('#glyph-card-1')).toHaveText('PDF');
  await expect(page.locator('#glyph')).not.toHaveAttribute('title', /.*/);
  expect(await page.locator('[title]').count()).toBe(0);
});

test('focus + i on a glyph opens its card; Escape closes it', async ({ page }) => {
  await page.locator('#glyph').focus();
  await page.keyboard.press('i');
  await expect(page.locator('#glyph-card-1')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#glyph-card-1')).toBeHidden();
});

test('the stacked date opens a card with the full date', async ({ page }) => {
  await page.locator('#date').focus();
  await page.keyboard.press('i');
  await expect(page.locator('#glyph-card-2')).toContainText('Tuesday 2026-12-08');
});

test('an owner glyph opens a formatted HTML hover card with heading, body, and definition list (issue #305)', async ({ page }) => {
  await page.locator('#owner-bot').focus();
  await page.keyboard.press('i');
  const card = page.locator('#glyph-card-3');
  await expect(card).toBeVisible();
  await expect(card.locator('.font-semibold')).toHaveText('api-client-9');
  await expect(card.locator('dt')).toHaveText('Owner type');
  await expect(card.locator('dd')).toHaveText('Bot / API client');
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});
