const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Tree tables (issue #106; oconeco/table in tree mode, table-tree.js). Fixture table t:
//   Root(1) > [ Alpha(2) > [ Leaf(3), Deep(6) > Tip(7) ], Beta(4) ]; Solo(5)
// starting with Root and Alpha open and Deep closed. Table f is a server-filtered result for "Leaf".
test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-tree.html', testInfo));
  const want = testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
  await expect(page.locator('#t-row-1')).toHaveAttribute('data-table-expand-bound', 'true');
});

const row = (page, n, t = 't') => page.locator(`#${t}-row-${n}`);
const toggle = (page, n, t = 't') => row(page, n, t).locator('[data-tree-toggle]');
const visible = async (page, t = 't') =>
  page.locator(`#${t} tbody > tr`).evaluateAll((rows) => rows.filter((r) => r.offsetParent !== null).map((r) => r.dataset.rowId));

test('first render shows what the server marked visible', async ({ page }) => {
  expect(await visible(page)).toEqual(['1', '2', '3', '6', '4', '5']);
  await expect(row(page, 6)).toHaveAttribute('aria-expanded', 'false');
  await expect(row(page, 7)).toBeHidden();
});

test('labels line up: toggles and same-width spacers put a level at the same x', async ({ page }) => {
  const x = async (sel) => (await page.locator(sel).boundingBox()).x;
  // Leaf (leaf, level 3) and Deep (parent, level 3) start their label at the same x
  expect(await x('#t-label-3')).toBeCloseTo(await x('#t-label-6'), 0);
  // a deeper level sits about 1rem further right
  const d = (await x('#t-label-3')) - (await x('#t-label-2'));
  expect(d).toBeGreaterThan(12);
  expect(d).toBeLessThan(20);
});

test('clicking the toggle collapses a parent and hides all its descendants, then restores them', async ({ page }) => {
  await toggle(page, 1).click();
  await expect(row(page, 1)).toHaveAttribute('aria-expanded', 'false');
  await expect(row(page, 1).locator('[data-tree-glyph]')).toHaveText('▸');
  expect(await visible(page)).toEqual(['1', '5']);
  await toggle(page, 1).click();
  await expect(row(page, 1)).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, 1).locator('[data-tree-glyph]')).toHaveText('▾');
  // Deep was closed before, so Tip stays hidden; Alpha was open, so Leaf and Deep are back
  expect(await visible(page)).toEqual(['1', '2', '3', '6', '4', '5']);
});

test('the toggle does not also expand the row; a click on the label still does', async ({ page }) => {
  await toggle(page, 2).click();
  await expect(row(page, 2)).toHaveAttribute('data-expanded', 'false');
  await page.locator('#t-label-4').click();
  await expect(row(page, 4)).toHaveAttribute('data-expanded', 'true');
});

test('ArrowLeft collapses and ArrowRight expands the focused row', async ({ page }) => {
  await row(page, 2).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(row(page, 2)).toHaveAttribute('aria-expanded', 'false');
  expect(await visible(page)).toEqual(['1', '2', '4', '5']);
  await page.keyboard.press('ArrowRight');
  await expect(row(page, 2)).toHaveAttribute('aria-expanded', 'true');
  expect(await visible(page)).toEqual(['1', '2', '3', '6', '4', '5']);
});

test('ArrowRight on an open parent moves to its first child; ArrowLeft on a child moves to its parent', async ({ page }) => {
  await row(page, 1).focus();
  await page.keyboard.press('ArrowRight');
  await expect(row(page, 2)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(row(page, 3)).toBeFocused();
  await page.keyboard.press('ArrowRight'); // a leaf: nothing happens
  await expect(row(page, 3)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(row(page, 2)).toBeFocused();
  await expect(row(page, 2)).toHaveAttribute('aria-expanded', 'true');
});

test('ArrowRight on a collapsed nested parent shows only its own subtree', async ({ page }) => {
  await row(page, 6).focus();
  await page.keyboard.press('ArrowRight');
  expect(await visible(page)).toEqual(['1', '2', '3', '6', '7', '4', '5']);
  await page.keyboard.press('ArrowLeft');
  expect(await visible(page)).toEqual(['1', '2', '3', '6', '4', '5']);
});

test('collapsing an ancestor keeps a nested open parent open for when it comes back', async ({ page }) => {
  await toggle(page, 6).click(); // open Deep: Tip shows
  expect(await visible(page)).toContain('7');
  await toggle(page, 1).click(); // collapse Root
  expect(await visible(page)).toEqual(['1', '5']);
  await toggle(page, 1).click();
  expect(await visible(page)).toEqual(['1', '2', '3', '6', '7', '4', '5']);
});

test('j/k step over rows hidden under a collapsed parent', async ({ page }) => {
  await toggle(page, 2).click(); // hides Leaf, Deep, Tip
  await row(page, 2).focus();
  await page.keyboard.press('j');
  await expect(row(page, 4)).toBeFocused();
  await page.keyboard.press('k');
  await expect(row(page, 2)).toBeFocused();
});

// The remembered cursor sits on Deep (a child of Alpha) and a collapse hides it while focus is
// elsewhere in the table (a real toggle click re-points the cursor to the toggled row, so the
// stale cursor is staged by hiding the rows the way table-tree.js does). j/k then move relative
// to Alpha (the nearest visible row above), not from the top of the table.
for (const [key, want] of [['j', 4], ['k', 1]]) {
  test(`${key} from a cursor row that a collapse hid moves relative to its collapsed ancestor (#110)`, async ({ page }) => {
    await row(page, 6).focus();
    await page.evaluate(() => {
      for (const n of [3, 6, 7]) document.getElementById(`t-row-${n}`).classList.add('hidden');
      const th = document.querySelector('#t thead th');
      th.tabIndex = -1;
      th.focus(); // focus stays in table t without touching the remembered cursor
    });
    await expect(row(page, 6)).toBeHidden();
    await page.keyboard.press(key);
    await expect(row(page, want)).toBeFocused();
  });
}

test('a filtered tree keeps the match under its open ancestors, and they still collapse', async ({ page }) => {
  expect(await visible(page, 'f')).toEqual(['1', '2', '3']);
  await expect(row(page, 1, 'f')).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, 2, 'f')).toHaveAttribute('aria-expanded', 'true');
  await toggle(page, 2, 'f').click();
  expect(await visible(page, 'f')).toEqual(['1', '2']);
  await toggle(page, 2, 'f').click();
  expect(await visible(page, 'f')).toEqual(['1', '2', '3']);
  // the two tables are independent
  expect(await visible(page)).toEqual(['1', '2', '3', '6', '4', '5']);
});

// Tree + details panel (issue #112): two buttons side by side in the first cell. The subtree toggle
// only shows/hides rows; the glyph only loads the panel. Neither may trigger the other.
test.describe('tree table with a details panel', () => {
  test.beforeEach(async ({ page }) => {
    await expect(row(page, 1, 'p')).toHaveAttribute('data-table-expand-bound', 'true');
    await page.evaluate(() => {
      window.__ajax = [];
      window.htmx.ajax = function (verb, url, opts) { window.__ajax.push([verb, url, opts.target, opts.swap]); };
    });
  });

  test('both buttons are present with distinct labels', async ({ page }) => {
    await expect(toggle(page, 1, 'p')).toHaveAttribute('aria-label', 'Collapse Root');
    await expect(page.locator('#p-glyph-1')).toHaveAttribute('aria-label', 'Details: Root');
  });

  test('clicking the toggle collapses the subtree and does not load the panel', async ({ page }) => {
    await toggle(page, 1, 'p').click();
    await expect(row(page, 1, 'p')).toHaveAttribute('aria-expanded', 'false');
    expect(await visible(page, 'p')).toEqual(['1']);
    expect(await page.evaluate(() => window.__ajax)).toEqual([]);
    await expect(row(page, 1, 'p')).not.toHaveAttribute('aria-current', 'true');
  });

  test('clicking the glyph loads the panel and does not collapse the subtree', async ({ page }) => {
    await page.locator('#p-glyph-1').click();
    expect(await page.evaluate(() => window.__ajax)).toEqual([['GET', '/panel/1', '#details', 'innerHTML']]);
    await expect(row(page, 1, 'p')).toHaveAttribute('aria-current', 'true');
    await expect(row(page, 1, 'p')).toHaveAttribute('aria-expanded', 'true');
    expect(await visible(page, 'p')).toEqual(['1', '2']);
  });
});
