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

test('Cell.badge(title), Cell.dateCompact, Cell.number(lowerBound), and Cell.textIcon open distinct hover cards with zero title attributes (issue #291)', async ({ page }) => {
  expect(await page.locator('[title]').count()).toBe(0);

  for (const [triggerSel, cardSel, expectedText] of [
    ['#badge-titled', '#glyph-card-4', 'Some pipeline stages pending'],
    ['#date-compact', '#glyph-card-5', 'Saturday 2026-10-03 19:15 UTC'],
    ['#num-compact', '#glyph-card-6', '12,345 (lower bound -- some documents have no word count yet)'],
    ['#num-full', '#glyph-card-7', 'lower bound -- some documents have no word count yet'],
    ['#text-icon', '#glyph-card-8', 'Description and notes'],
  ]) {
    await expect(page.locator(cardSel)).toBeHidden();
    await page.locator(triggerSel).focus();
    await page.keyboard.press('i');
    await expect(page.locator(cardSel)).toBeVisible();
    await expect(page.locator(cardSel)).toContainText(expectedText);
    await page.keyboard.press('Escape');
    await expect(page.locator(cardSel)).toBeHidden();
  }
});
