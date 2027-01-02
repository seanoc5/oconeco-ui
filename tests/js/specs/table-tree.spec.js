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

// Issue #501, requirement 5: a tree with no details has nothing for a row click to open, so it draws
// no expand cue and a click leaves the row unexpanded and unselected. (This replaces the old
// "a click on the label still expands" expectation, which was the misleading inline expansion.)
test('a tree without details gives no expand hint: no expand glyph, a row click does nothing', async ({ page }) => {
  await expect(page.locator('#t [data-table-expand-toggle]')).toHaveCount(0);
  await toggle(page, 2).click();
  await expect(row(page, 2)).toHaveAttribute('data-expanded', 'false');
  await page.locator('#t-docs-4').click();
  await expect(row(page, 4)).toHaveAttribute('data-expanded', 'false');
  await expect(row(page, 4)).not.toHaveAttribute('data-selected', 'true');
  // the keyboard cursor still works and still marks its row
  await page.keyboard.press('j');
  await expect(page.locator('#t tbody > tr:focus')).toHaveCount(1);
  // a later pointer click drops the keyboard accent instead of leaving it on the old row
  await page.locator('#t-docs-1').click(); // j left the cursor on Solo (5); a click on Root moves it
  await expect(page.locator('#t tbody > tr[data-selected="true"]')).toHaveCount(0);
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

// Tree + expandable details (issue #501). Fixture table k (details on every row):
//   Root(1) > [ Alpha(2) > [ Leaf(3), Deep(5) > Tip(6) ], Beta(4) ]; Root, Alpha open, Deep closed.
// Table z has lazy details: Root(1) > Child(2).
test.describe('tree table with expandable details', () => {
  const detail = (n, t = 'k') => page_(t, n);
  const page_ = (t, n) => `#${t}-detail-row-${n}`;
  const shown = async (page, t = 'k') =>
    page.locator(`#${t} tbody > tr`).evaluateAll((rows) => rows.filter((r) => r.offsetParent !== null).map((r) => (r.hasAttribute('data-detail') ? 'd' : '') + r.dataset.rowId));

  test.beforeEach(async ({ page }) => {
    await expect(row(page, 1, 'k')).toHaveAttribute('data-table-expand-bound', 'true');
  });

  test('a click on the row opens its detail; the toggle only opens the branch', async ({ page }) => {
    await page.locator('#k-docs-3, #k-row-3 td:last-child').first().click();
    await expect(page.locator(detail(3))).toBeVisible();
    await expect(row(page, 3, 'k')).toHaveAttribute('data-expanded', 'true');
    await toggle(page, 5, 'k').click();
    await expect(row(page, 5, 'k')).toHaveAttribute('aria-expanded', 'true');
    await expect(row(page, 5, 'k')).toHaveAttribute('data-expanded', 'false');
    expect(await shown(page, 'k')).toEqual(['1', '2', '3', 'd3', '5', '6', '4']);
  });

  test('the label link still navigates instead of opening the detail', async ({ page }) => {
    await page.evaluate(() => { document.querySelector('#k-row-4 a').addEventListener('click', (e) => e.preventDefault()); });
    await page.locator('#k-row-4 a[data-row-link]').click();
    await expect(row(page, 4, 'k')).toHaveAttribute('data-expanded', 'false');
  });

  test('ARIA: the row keeps the branch state, the detail button carries the detail state', async ({ page }) => {
    await row(page, 2, 'k').locator('td:last-child').click();
    await expect(row(page, 2, 'k')).toHaveAttribute('aria-expanded', 'true'); // branch open
    await expect(page.locator('#k-glyph-2')).toHaveAttribute('aria-expanded', 'true'); // detail open
    await toggle(page, 2, 'k').click(); // close the branch
    await expect(row(page, 2, 'k')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#k-glyph-2')).toHaveAttribute('aria-expanded', 'true'); // detail unaffected
    await expect(page.locator(detail(2))).toBeVisible();
    await expect(row(page, 4, 'k')).not.toHaveAttribute('aria-expanded', /.*/); // a leaf has no branch state
  });

  test('collapsing the parent hides the open detail; reopening shows both again', async ({ page }) => {
    await row(page, 3, 'k').locator('td:last-child').click();
    expect(await shown(page, 'k')).toEqual(['1', '2', '3', 'd3', '5', '4']);
    await toggle(page, 2, 'k').click();
    expect(await shown(page, 'k')).toEqual(['1', '2', '4']);
    await expect(page.locator(detail(3))).toBeHidden();
    await toggle(page, 2, 'k').click();
    expect(await shown(page, 'k')).toEqual(['1', '2', '3', 'd3', '5', '4']);
    await expect(page.locator('#k-glyph-3')).toHaveAttribute('aria-expanded', 'true');
  });

  test('nested: a detail two levels down hides with any ancestor and only returns when all are open', async ({ page }) => {
    await toggle(page, 5, 'k').click(); // open Deep so Tip shows
    await row(page, 6, 'k').locator('td:last-child').click();
    expect(await shown(page, 'k')).toEqual(['1', '2', '3', '5', '6', 'd6', '4']);
    await toggle(page, 1, 'k').click();
    expect(await shown(page, 'k')).toEqual(['1']);
    await toggle(page, 1, 'k').click();
    expect(await shown(page, 'k')).toEqual(['1', '2', '3', '5', '6', 'd6', '4']);
    await toggle(page, 5, 'k').click(); // close Deep alone: Tip and its detail go, the rest stays
    expect(await shown(page, 'k')).toEqual(['1', '2', '3', '5', '4']);
    await toggle(page, 5, 'k').click(); // reopen Deep: Tip and its still-open detail return together
    expect(await shown(page, 'k')).toEqual(['1', '2', '3', '5', '6', 'd6', '4']);
  });

  test('the row carrying the detail can collapse its own branch without losing its detail', async ({ page }) => {
    await row(page, 2, 'k').locator('td:last-child').click();
    await toggle(page, 2, 'k').click();
    expect(await shown(page, 'k')).toEqual(['1', '2', 'd2', '4']);
  });

  test('j/k, Left/Right and firstChild ignore detail rows', async ({ page }) => {
    await row(page, 3, 'k').locator('td:last-child').click();
    await row(page, 2, 'k').focus();
    await page.keyboard.press('ArrowRight'); // open parent: moves to first child, not into the detail row
    await expect(row(page, 3, 'k')).toBeFocused();
    await page.keyboard.press('j');
    await expect(row(page, 5, 'k')).toBeFocused(); // steps over Leaf's open detail
    await page.keyboard.press('k');
    await expect(row(page, 3, 'k')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(row(page, 2, 'k')).toBeFocused();
  });

  test('keyboard path: Enter on a focused row opens its detail, Enter again closes it; Right/Left keep the branch meaning', async ({ page }) => {
    await row(page, 5, 'k').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator(detail(5))).toBeVisible();
    await expect(row(page, 5, 'k')).toHaveAttribute('aria-expanded', 'false'); // branch untouched
    await page.keyboard.press('ArrowRight');
    await expect(row(page, 5, 'k')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator(detail(5))).toBeVisible(); // detail still open
    await page.keyboard.press('ArrowLeft');
    await expect(row(page, 5, 'k')).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(page.locator(detail(5))).toBeHidden();
    // o still opens the primary link
    const hash = await (async () => { await page.keyboard.press('o'); return page.evaluate(() => location.hash); })();
    expect(hash).toBe('#5');
  });

  test('one detail open at a time: opening another closes the first', async ({ page }) => {
    await row(page, 3, 'k').locator('td:last-child').click();
    await row(page, 4, 'k').locator('td:last-child').click();
    expect(await shown(page, 'k')).toEqual(['1', '2', '3', '5', '4', 'd4']);
  });

  test('history: after Back an open detail under a collapsed branch does not come back visible', async ({ page }) => {
    await row(page, 3, 'k').locator('td:last-child').click();
    await toggle(page, 2, 'k').click();
    expect(await shown(page, 'k')).toEqual(['1', '2', '4']);
    // A re-run of the bind pass (what a restore's htmx load does) with the open row still remembered...
    await page.evaluate(() => window.htmx.trigger(document.body, 'htmx:load', { elt: document.body }));
    expect(await shown(page, 'k')).toEqual(['1', '2', '4']);
    // ...and the restore event itself (cache-hit Back closes stale open rows).
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('htmx:historyRestore', { detail: { cacheMiss: false } })));
    expect(await shown(page, 'k')).toEqual(['1', '2', '4']);
    await toggle(page, 2, 'k').click();
    expect(await shown(page, 'k')).not.toContain('d3');
  });

  // Leaf's detail is open, then Alpha is collapsed: the open detail is hidden, and the keys must
  // act on the focused row (Beta), not on the row nobody can see.
  async function openLeafCollapseAlphaFocusBeta(page) {
    await row(page, 3, 'k').locator('td:last-child').click();
    await toggle(page, 2, 'k').click();
    expect(await shown(page, 'k')).toEqual(['1', '2', '4']);
    await row(page, 4, 'k').focus();
  }

  test('o with the open row hidden under a collapsed branch opens the focused row\'s link', async ({ page }) => {
    await openLeafCollapseAlphaFocusBeta(page);
    await page.keyboard.press('o');
    expect(await page.evaluate(() => location.hash)).toBe('#4');
  });

  test('o with the open row still visible keeps opening that row\'s link', async ({ page }) => {
    await row(page, 3, 'k').locator('td:last-child').click();
    await row(page, 4, 'k').focus();
    await page.keyboard.press('o');
    expect(await page.evaluate(() => location.hash)).toBe('#3');
  });

  for (const key of ['e', 'F2']) {
    test(`${key} with the open row hidden under a collapsed branch opens the focused row's detail`, async ({ page }) => {
      await openLeafCollapseAlphaFocusBeta(page);
      await page.keyboard.press(key);
      await expect(page.locator(detail(4))).toBeVisible();
      await expect(row(page, 4, 'k')).toHaveAttribute('data-expanded', 'true');
      await expect(row(page, 3, 'k')).toHaveAttribute('data-expanded', 'false'); // one open at a time
      expect(await shown(page, 'k')).toEqual(['1', '2', '4', 'd4']);
    });
  }

  test('e with the open row still visible keeps closing it, wherever the cursor is', async ({ page }) => {
    await row(page, 3, 'k').locator('td:last-child').click();
    await row(page, 4, 'k').focus();
    await page.keyboard.press('e');
    await expect(page.locator(detail(3))).toBeHidden();
    await expect(row(page, 4, 'k')).toHaveAttribute('data-expanded', 'false');
  });

  // Leaf's hidden detail holds unsaved input: opening Beta's must not close it. The blocking row
  // is brought into view (Alpha reopens), focused and named in the notice.
  const openBeta = {
    e: (page) => page.keyboard.press('e'),
    Enter: (page) => page.keyboard.press('Enter'),
    click: (page) => row(page, 4, 'k').locator('td:last-child').click(),
  };
  for (const [name, act] of Object.entries(openBeta)) {
    test(`${name} on another row keeps a hidden open detail with unsaved input and shows which row blocks`, async ({ page }) => {
      await openLeafCollapseAlphaFocusBeta(page);
      await page.evaluate(() => { document.querySelector('#k-detail-row-3').dataset.dirty = 'true'; });
      await page.evaluate(() => {
        window.__blocked = [];
        document.addEventListener('table:collapse-blocked', (e) => window.__blocked.push(e.detail.rowId));
      });
      await act(page);
      await expect(row(page, 2, 'k')).toHaveAttribute('aria-expanded', 'true'); // Alpha reopened
      await expect(page.locator(detail(3))).toBeVisible(); // Leaf and its unsaved detail are on screen
      await expect(row(page, 3, 'k')).toHaveAttribute('data-expanded', 'true');
      await expect(row(page, 3, 'k')).toBeFocused();
      await expect(page.locator(detail(4))).toBeHidden(); // Beta did not open
      await expect(row(page, 4, 'k')).toHaveAttribute('data-expanded', 'false');
      await expect(page.locator('[data-table-expand-status]')).toContainText('Leaf');
      expect(await page.evaluate(() => window.__blocked)).toEqual(['3']);
    });
  }

  test('a clean hidden open detail does not block: opening another row just closes it', async ({ page }) => {
    await openLeafCollapseAlphaFocusBeta(page);
    await row(page, 4, 'k').locator('td:last-child').click();
    await expect(page.locator(detail(4))).toBeVisible();
    await expect(row(page, 2, 'k')).toHaveAttribute('aria-expanded', 'false'); // the branch stays collapsed
    expect(await shown(page, 'k')).toEqual(['1', '2', '4', 'd4']);
  });

  test('lazy details load once across a branch collapse and reopen', async ({ page }) => {
    await page.evaluate(() => {
      window.__loads = 0;
      document.querySelector('#z-detail-row-2 [data-table-expand-content]').addEventListener('table-expand:load', () => { window.__loads++; });
    });
    await row(page, 2, 'z').locator('td:last-child').click();
    await expect(page.locator(detail(2, 'z'))).toBeVisible();
    await toggle(page, 1, 'z').click();
    await expect(page.locator(detail(2, 'z'))).toBeHidden();
    await toggle(page, 1, 'z').click();
    await expect(page.locator(detail(2, 'z'))).toBeVisible();
    await page.evaluate(() => window.htmx.trigger(document.body, 'htmx:load', { elt: document.body }));
    expect(await page.evaluate(() => window.__loads)).toBe(1);
  });
});
