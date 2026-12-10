const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// UI policy §5 (issue #107): the label is the only link and the leading glyph is the expand button; whitespace expands the row (one at a time,
// not when the click ends a text selection); an open row shows its full text (no "Show all" overlay,
// oconeco-ui#181), a row with nothing cut off draws no expand cue, `o` opens the row's detail link; a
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

test('there is no Show all button or dialog; o opens the expanded row\'s detail link', async ({ page }) => {
  await expect(page.locator('[data-table-show-all], dialog')).toHaveCount(0);
  await page.locator('#glyph-1').click();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'true');
  await page.keyboard.press('o');
  await expect(page).toHaveURL(/#post-1$/);
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'true');
});

test('o opens the focused row\'s detail link with nothing expanded', async ({ page }) => {
  await row(page, 2).focus();
  await page.keyboard.press('o');
  await expect(page).toHaveURL(/#post-2$/);
});

test('an open row shows its full text; a cell past --oc-row-max scrolls inside itself', async ({ page }) => {
  await page.locator('#glyph-1').click();
  // Outside a panel the default is 50vh; a panel sets half its own height. Stand in for a short panel.
  await page.evaluate(() => document.getElementById('t').style.setProperty('--oc-row-max', '30px'));
  const clip = page.locator('#label-clip-1');
  const m = await clip.evaluate((el) => ({ client: el.clientHeight, scroll: el.scrollHeight }));
  expect(m.client).toBeLessThanOrEqual(31);
  expect(m.scroll).toBeGreaterThan(m.client);
});

test('a row with nothing cut off draws no expand cue and does not expand', async ({ page }) => {
  await expect(row(page, 3)).toHaveAttribute('data-expandable', 'false');
  await expect(page.locator('#glyph-3')).toBeHidden();
  await expect(row(page, 1)).toHaveAttribute('data-expandable', 'true');
  await expect(page.locator('#glyph-1')).toBeVisible();
  await page.locator('#linked-3').click();
  await expect(row(page, 3)).toHaveAttribute('data-expanded', 'false');
  await row(page, 3).focus();
  await page.keyboard.press('e');
  await expect(row(page, 3)).toHaveAttribute('data-expanded', 'false');
});

test('a row gains the cue when the table narrows enough to cut its text off', async ({ page }) => {
  await expect(row(page, 3)).toHaveAttribute('data-expandable', 'false');
  await page.evaluate(() => {
    document.getElementById('label-link-3').textContent = 'Short no more: this title now runs past the end of its line, so the row has more to show';
    document.getElementById('t').parentElement.style.width = '699px'; // a width change is what re-measures
  });
  await expect(row(page, 3)).toHaveAttribute('data-expandable', 'true');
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

// Issue #195: the pop-out icon is a real link to the detail page and never toggles the row; a plain cell
// still expands; `o` still opens the detail link (the label's, which comes first in the row).
test('clicking the pop-out icon navigates and does not expand the row', async ({ page }) => {
  await page.locator('#popout-1').click();
  await expect(page).toHaveURL(/#popout-1-went$/);
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'false');
});

test('a row without a detail URL has no pop-out link; a plain cell still expands the row', async ({ page }) => {
  await expect(row(page, 3).locator('[data-row-popout]')).toHaveCount(0);
  await page.locator('#linked-1').click();
  await expect(row(page, 1)).toHaveAttribute('data-expanded', 'true');
  await expect(page).not.toHaveURL(/went/);
});

test('o still opens the label link, not the pop-out icon', async ({ page }) => {
  await row(page, 1).focus();
  await page.keyboard.press('o');
  await expect(page).toHaveURL(/#post-1$/);
});
