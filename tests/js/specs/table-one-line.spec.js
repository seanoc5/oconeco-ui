const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// One-line rows (UI policy §5 "Full by default; rows are one line", TableModelBuilder.oneLineRows()).
test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-one-line.html', testInfo));
  const want = testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
  await expect(page.locator('#long')).toHaveAttribute('data-hover-card-bound', 'true');
});

const card = (page) => page.locator('#t-clip-card');

test('a row with long text stays one line high', async ({ page }) => {
  const rowH = (await page.locator('#t-row-1').boundingBox()).height;
  const lineH = (await page.locator('#short').boundingBox()).height;
  expect(rowH).toBeLessThan(lineH * 1.6 + 8);
  expect(await page.locator('#long').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test('the actions column stays inside the table', async ({ page }) => {
  const table = await page.locator('#t').boundingBox();
  const actions = await page.locator('#actions').boundingBox();
  expect(actions.x + actions.width).toBeLessThanOrEqual(table.x + table.width + 0.5);
  expect(table.width).toBeLessThanOrEqual(600.5);
});

test('hovering a cut-off cell shows its text; a short cell shows nothing', async ({ page }) => {
  await page.locator('#short').hover();
  await page.waitForTimeout(700);
  await expect(card(page)).toBeHidden();

  await page.locator('#long').hover();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toContainText('so it must be cut off with an ellipsis');

  await page.mouse.move(590, 400);
  await expect(card(page)).toBeHidden();
});

test('very long text is capped at about 400 characters', async ({ page }) => {
  await page.locator('#huge').hover();
  await expect(card(page)).toBeVisible();
  const text = await card(page).textContent();
  expect(text.length).toBeLessThanOrEqual(401);
  expect(text.endsWith('…')).toBe(true);
});

test('i on a focused row opens its first cut-off cell', async ({ page }) => {
  await page.locator('#t-row-1').focus();
  await page.keyboard.press('i');
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toContainText('A very long title');
});
