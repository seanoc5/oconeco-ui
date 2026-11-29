const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// UI policy §5 (issue #107): the label is the only link and the leading glyph is the expand button; whitespace expands the row (one at a time,
// not when the click ends a text selection); "Show all" (o) opens the row in a <dialog>; a
// details-panel workspace loads the panel instead.
test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-row-expand.html', testInfo));
  const want = testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
  await expect(page.locator('#t-row-1')).toHaveAttribute('data-table-expand-bound', 'true');
});

const row = (page, n) => page.locator(`#t-row-${n}`);
const lineH = 20;

test('clicking whitespace expands the row to several lines; clicking again collapses it', async ({ page }) => {
  const before = (await page.locator('#label-clip-1').boundingBox()).height;
  expect(before).toBeLessThanOrEqual(lineH + 1);
  await page.locator('#snippet-1').click();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'true');
  const after = (await page.locator('#label-clip-1').boundingBox()).height;
  expect(after).toBeGreaterThan(lineH * 1.5);
  expect(after).toBeLessThanOrEqual(lineH * 5 + 1);
  await page.locator('#linked-1').click();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
});

test('the glyph button expands and collapses the row and reflects it in aria-expanded', async ({ page }) => {
  await expect(page.locator('#glyph-1')).toHaveAttribute('aria-expanded', 'false');
  await page.locator('#glyph-1').click();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'true');
  await expect(page.locator('#glyph-1')).toHaveAttribute('aria-expanded', 'true');
  await expect(page).not.toHaveURL(/#post-1$/);
  await page.locator('#glyph-1').click();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
  await expect(page.locator('#glyph-1')).toHaveAttribute('aria-expanded', 'false');
});

test('the label link navigates and does not expand; a button in the row does not expand', async ({ page }) => {
  await page.locator('#label-link-1').click();
  await expect(page).toHaveURL(/#post-1$/);
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
  await page.locator('#act-1').click();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
});

test('the glyph button works from the keyboard (Space and Enter on the focused button)', async ({ page }) => {
  await page.locator('#glyph-2').focus();
  await page.keyboard.press('Space');
  await expect(row(page, 2)).toHaveAttribute('data-expanded', 'true');
  await page.locator('#glyph-2').focus();
  await page.keyboard.press('Enter');
  await expect(row(page, 2)).toHaveAttribute('data-expanded', 'false');
});

test('only one row is open at a time', async ({ page }) => {
  await page.locator('#glyph-1').click();
  await page.locator('#glyph-2').click();
  await expect(row(page, 2)).toHaveAttribute('data-expanded', 'true');
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
});

test('a click that ends a text selection does not expand', async ({ page }) => {
  const box = await page.locator('#linked-1').boundingBox();
  await page.mouse.move(box.x + 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 4, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.getSelection().toString().length)).toBeGreaterThan(0);
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
});

test('Show all appears only on the expanded row and o opens the whole row in the dialog', async ({ page }) => {
  await expect(page.locator('#show-all-1')).toBeHidden();
  await page.locator('#glyph-1').click();
  await expect(page.locator('#show-all-1')).toBeVisible();
  await page.keyboard.press('o');
  const dialog = page.locator('#t-show-all');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-show-all-title]')).toHaveText(/^First post with a title long enough/);
  await expect(dialog.locator('dt')).toHaveText(['Title', 'Linked to']);
  await expect(dialog.locator('dd').nth(0)).toContainText('a matching snippet');
  await expect(dialog.locator('dd mark')).toHaveText('matching');
  await expect(dialog.locator('dd').nth(1)).toHaveText('Answer to a question about something rather long');
  // Escape closes the dialog first and leaves the row open; the next Escape collapses the row.
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
});

test('the Show all button opens the dialog and Close shuts it', async ({ page }) => {
  await page.locator('#glyph-1').click();
  await page.locator('#show-all-1').click();
  await expect(page.locator('#t-show-all')).toBeVisible();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'true');
  await page.locator('#show-all-close').click();
  await expect(page.locator('#t-show-all')).toBeHidden();
});

test('o does nothing with no row expanded', async ({ page }) => {
  await row(page, 1).focus();
  await page.keyboard.press('o');
  await expect(page.locator('#t-show-all')).toBeHidden();
});

test('Enter opens the label link of the focused row', async ({ page }) => {
  await row(page, 2).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#post-2$/);
});

test('e expands the focused row in place and Escape collapses it', async ({ page }) => {
  await row(page, 1).focus();
  await page.keyboard.press('e');
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
});

test('a details-panel table loads the clicked row into the panel instead of expanding', async ({ page }) => {
  await page.evaluate(() => {
    window.__ajax = [];
    window.htmx.ajax = function (verb, url, opts) { window.__ajax.push([verb, url, opts.target, opts.swap]); };
  });
  await page.locator('#p-cell-2').click();
  expect(await page.evaluate(() => window.__ajax)).toEqual([['GET', '/panel/2', '#details', 'innerHTML']]);
  await expect(page.locator('#p-row-2')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#p-row-2')).toHaveAttribute('data-expanded', 'false');
  await page.locator('#p-cell-1').click();
  await expect(page.locator('#p-row-1')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#p-row-2')).not.toHaveAttribute('aria-current', 'true');
});

test('the glyph button in a details-panel table loads the panel', async ({ page }) => {
  await page.evaluate(() => {
    window.__ajax = [];
    window.htmx.ajax = function (verb, url, opts) { window.__ajax.push([verb, url, opts.target, opts.swap]); };
  });
  await page.locator('#p-glyph-1').click();
  expect(await page.evaluate(() => window.__ajax)).toEqual([['GET', '/panel/1', '#details', 'innerHTML']]);
  await expect(page.locator('#p-row-1')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#p-row-1')).toHaveAttribute('data-expanded', 'false');
});
