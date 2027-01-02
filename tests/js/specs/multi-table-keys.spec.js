const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

let pageErrors;
test.beforeEach(async ({ page }, testInfo) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.goto(fixtureUrl('multi-table.html', testInfo));
  await expect(page.locator('#a-row-0')).toHaveAttribute('data-table-expand-bound', 'true');
});
test.afterEach(() => expect(pageErrors).toEqual([]));

const focusedId = (page) => page.evaluate(() => document.activeElement && document.activeElement.id);

test.describe('j/k reach every table (issue #162)', () => {
  test('j with nothing focused starts on the first row of the first visible table', async ({ page }) => {
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('a-row-0');
  });

  test('ArrowDown with nothing focused does not hijack page scrolling', async ({ page }) => {
    await page.keyboard.press('ArrowDown');
    expect(await focusedId(page)).not.toMatch(/-row-/);
  });

  test('j at the last row moves to the first row of the next table, k comes back', async ({ page }) => {
    await page.locator('#a-row-2').focus();
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('b-row-0');
    await page.keyboard.press('k');
    expect(await focusedId(page)).toBe('a-row-2');
  });

  test('j at the very last table stays; k at the very first row stays', async ({ page }) => {
    await page.locator('#b-row-2').focus();
    await page.keyboard.press('j');           // c is in a folded panel: skipped, nothing after b
    expect(await focusedId(page)).toBe('b-row-2');
    await page.locator('#a-row-0').focus();
    await page.keyboard.press('k');
    expect(await focusedId(page)).toBe('a-row-0');
  });

  test('a folded panel\'s table is skipped, then reachable once opened', async ({ page }) => {
    await page.click('#tc');
    await page.locator('#b-row-2').focus();
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('c-row-0');
  });

  test('data-cursor-wrap="stop" keeps the cursor at the table edge', async ({ page }) => {
    await page.click('#tc');
    await page.locator('#c-row-0').focus();
    await page.keyboard.press('k');           // c opts out: no hop back to b
    expect(await focusedId(page)).toBe('c-row-0');
    await page.locator('#c-row-2').focus();
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('c-row-2');
  });

  test('after jumping to a panel, j enters that panel\'s table, not the default', async ({ page }) => {
    await page.keyboard.press('Shift+J');
    await page.keyboard.press('Shift+J');   // panel Beta's toggle
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('b-row-0');
  });

  test('j on a folded panel\'s header does nothing; after unfolding it enters that panel (issue #164)', async ({ page }) => {
    await page.locator('#tc').focus();         // Gamma is folded
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('tc');  // not the default table in Alpha
    await page.keyboard.press('k');
    expect(await focusedId(page)).toBe('tc');
    await page.keyboard.press('z');            // unfold
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('c-row-0');
  });

  test('data-default-table picks the entry table', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('multi-table.html', testInfo) + '&default=b');
    await expect(page.locator('#a-row-0')).toHaveAttribute('data-table-expand-bound', 'true');
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('b-row-0');
  });
});

test.describe('j/k from a panel without a table (issue #506)', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('multi-table.html', testInfo) + '&notes=1');
    await expect(page.locator('#a-row-0')).toHaveAttribute('data-table-expand-bound', 'true');
  });

  test('j from the Notes panel enters the first row of the next table, not the first table', async ({ page }) => {
    await page.locator('#tn').focus();
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('b-row-0');
  });

  test('k from the Notes panel enters the last row of the previous table', async ({ page }) => {
    await page.locator('#tn').focus();
    await page.keyboard.press('k');
    expect(await focusedId(page)).toBe('a-row-2');
  });

  test('reached with Shift+J, then j, lands on the table below', async ({ page }) => {
    await page.keyboard.press('Shift+J');
    await page.keyboard.press('Shift+J');   // Notes toggle
    expect(await focusedId(page)).toBe('tn');
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('b-row-0');
  });

  test('no visible table below: j does nothing (the folded table c is skipped)', async ({ page }) => {
    // Two visible tables (a, b) stay, so the one-table rule does not apply: Notes goes after Beta.
    await page.evaluate(() => {
      document.getElementById('pb').insertAdjacentElement('afterend', document.getElementById('pn'));
    });
    await page.locator('#tn').focus();
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('tn');
  });

  test('no visible table above: k does nothing when two tables lie below', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('pa').insertAdjacentElement('beforebegin', document.getElementById('pn'));
    });
    await page.locator('#tn').focus();
    await page.keyboard.press('k');
    expect(await focusedId(page)).toBe('tn');
  });

  test('one table only: j from a text-only panel after it, and k from one before it, enter its first row', async ({ page }) => {
    await page.evaluate(() => document.getElementById('pb').remove());   // leaves table a (c is folded) and Notes after it
    await page.locator('#tn').focus();
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('a-row-0');
    await page.evaluate(() => {
      const pa = document.getElementById('pa');
      pa.parentNode.insertBefore(document.getElementById('pn'), pa);     // Notes now before table a
      document.getElementById('tn').focus();
    });
    await page.keyboard.press('k');
    expect(await focusedId(page)).toBe('a-row-0');
  });

  test('nothing focused: j still enters the first table', async ({ page }) => {
    await page.keyboard.press('j');
    expect(await focusedId(page)).toBe('a-row-0');
  });
});

test.describe('panel keys (issue #162)', () => {
  test('Shift+J / Shift+K step through visible panels with focus on the toggle', async ({ page }) => {
    await page.keyboard.press('Shift+J');
    expect(await focusedId(page)).toBe('ta');
    await page.keyboard.press('Shift+J');
    expect(await focusedId(page)).toBe('tb');
    await page.keyboard.press('Shift+J');
    expect(await focusedId(page)).toBe('tc');   // the folded panel's own header is still visible
    await page.keyboard.press('Shift+J');
    expect(await focusedId(page)).toBe('tc');   // no wrap past the last
    await page.keyboard.press('Shift+K');
    expect(await focusedId(page)).toBe('tb');
  });

  test('z folds and unfolds the current panel; focus inside a folded body moves to its toggle', async ({ page }) => {
    await page.locator('#a-row-1').focus();
    await page.keyboard.press('z');
    await expect(page.locator('#pa-body')).toBeHidden();
    expect(await focusedId(page)).toBe('ta');
    await page.keyboard.press('z');
    await expect(page.locator('#pa-body')).toBeVisible();
  });

  test('the focused toggle is scrolled into view and shows an outline', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 300 });
    await page.evaluate(() => { document.getElementById('pa-body').style.height = '900px'; });
    await page.keyboard.press('Shift+J');
    await page.keyboard.press('Shift+J');
    await expect(page.locator('#tb')).toBeInViewport();
    const outline = await page.locator('#tb').evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');
  });

  test('the ? overlay lists the panel keys', async ({ page }) => {
    await page.keyboard.press('Shift+?');
    const body = page.locator('#keymap-help-body');
    await expect(body).toContainText('Jump to the next panel');
    await expect(body).toContainText('Fold or unfold the current panel');
  });
});
