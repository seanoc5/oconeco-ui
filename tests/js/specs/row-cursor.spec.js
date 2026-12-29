const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-cursor.html', testInfo));
  await expect(page.locator('#t-row-0')).toHaveAttribute('data-table-expand-bound', 'true');
});

const cb = (page, i) => page.locator(`#t-row-${i} input`);
const detail = (page, i) => page.locator(`#t-detail-row-${i}`);
// Index of the data row holding focus (the row itself or a child), or null.
const focusedRow = (page) => page.evaluate(() => {
  const r = document.activeElement && document.activeElement.closest('tbody tr');
  const m = r && /^t-row-(\d+)$/.exec(r.id);
  return m ? Number(m[1]) : null;
});

test.describe('j/k/arrows from a focused row checkbox move the cursor', () => {
  for (const [key, want] of [['j', 6], ['k', 4], ['ArrowDown', 6], ['ArrowUp', 4]]) {
    test(`${key} from row 5's checkbox lands on row ${want}`, async ({ page }) => {
      await cb(page, 5).focus();
      await page.keyboard.press(key);
      expect(await focusedRow(page)).toBe(want);
    });
  }
});

test('x on a focused row checkbox toggles that row only', async ({ page }) => {
  await cb(page, 5).focus();
  await page.keyboard.press('x');
  await expect(cb(page, 5)).toBeChecked();
  await expect(cb(page, 0)).not.toBeChecked();
  await page.keyboard.press('x');
  await expect(cb(page, 5)).not.toBeChecked();
});

test('x on a focused row (not its checkbox) checks that row', async ({ page }) => {
  await page.locator('#t-row-2').focus();
  await page.keyboard.press('x');
  await expect(cb(page, 2)).toBeChecked();
});

// G2 (issue #26): the cursor is deliberately left STALE on row 2, then focus goes to row 5's
// checkbox. Only the row's focusin listener moves the cursor to 5; with a plain `focus` listener
// (which a child's focus never fires) `e` would act on row 2 instead. Checking row 2 (the stale
// one) is what makes this fail on that regression; the earlier page checked row 4, which was closed
// either way.
test('e from row 5 checkbox opens row 5, not the stale cursor row 2', async ({ page }) => {
  await page.locator('#t-row-2').focus();   // cursor -> 2
  await cb(page, 5).focus();                // cursor must follow to 5 via focusin
  await page.keyboard.press('e');
  await expect(detail(page, 5)).toBeVisible();
  await expect(detail(page, 2)).toBeHidden();
  await page.keyboard.press('e');
  await expect(detail(page, 5)).toBeHidden();
});

test('activeRow follows focus onto a row checkbox', async ({ page }) => {
  await page.locator('#t-row-2').focus();
  await cb(page, 5).focus();
  expect(await page.evaluate(() => window.tableExpand.activeRow(document.getElementById('t')).id)).toBe('t-row-5');
});

test('radio keeps the arrows; text input keeps j', async ({ page }) => {
  await page.evaluate(() => {
    const td = document.querySelector('#t-row-5 td');
    td.insertAdjacentHTML('beforeend', '<input id="rad" type="radio"><input id="txt" type="text">');
  });
  await page.locator('#rad').focus();
  await page.keyboard.press('ArrowDown');
  expect(await focusedRow(page)).toBe(5);
  expect(await page.evaluate(() => document.activeElement.id)).toBe('rad');
  await page.locator('#txt').focus();
  await page.keyboard.press('j');
  expect(await page.evaluate(() => document.activeElement.id)).toBe('txt');
});

// Issue #26 item 1: a checkbox inside an OPEN detail row is part of that form; j/k/arrows must
// not yank focus out to the row cursor.
test.describe('keys on a checkbox in an open detail row stay in the detail row', () => {
  for (const key of ['j', 'k', 'ArrowDown', 'ArrowUp']) {
    test(key, async ({ page }) => {
      await page.locator('#t-row-3').focus();
      await page.keyboard.press('e');
      await expect(detail(page, 3)).toBeVisible();
      await page.locator('#dcb-3').focus();
      await page.keyboard.press(key);
      expect(await page.evaluate(() => document.activeElement.id)).toBe('dcb-3');
    });
  }
});

// Issue #41: the guard covers every non-data body row, including a row of a table nested inside an
// open detail row (its id lacks the data-row prefix), so j/k/arrows stay put there too.
test.describe('keys inside a nested table in an open detail row stay there', () => {
  for (const key of ['j', 'k', 'ArrowDown', 'ArrowUp']) {
    test(key, async ({ page }) => {
      await page.locator('#t-row-3').focus();
      await page.keyboard.press('e');
      await expect(detail(page, 3)).toBeVisible();
      // Opening focuses the first field after a 50ms timer (focusFirstField); let it land first or
      // it steals focus back from the nested checkbox on a slow runner.
      await expect(page.locator('#dcb-3')).toBeFocused();
      await page.evaluate(() => {
        document.querySelector('#dcb-3').insertAdjacentHTML('afterend',
          '<table><tbody><tr id="nested-row"><td><input id="ncb" type="checkbox"></td></tr></tbody></table>');
      });
      await page.locator('#ncb').focus();
      await page.keyboard.press(key);
      expect(await page.evaluate(() => document.activeElement.id)).toBe('ncb');
    });
  }
});

// Issue #333 (UI-KEY-21): single-table pages match multi-table entry semantics. With nothing
// focused, the first j lands on row 0 (not row 1), subsequent j moves down, and the last row is
// a hard stop when there is no next table to hand off to.
test('single-table page: first j with nothing focused lands on row 0; the last row is a hard stop', async ({ page }) => {
  await page.keyboard.press('j');
  expect(await focusedRow(page)).toBe(0);
  await page.keyboard.press('j');
  expect(await focusedRow(page)).toBe(1);
  await page.locator('#t-row-7').focus();
  await page.keyboard.press('j');
  expect(await focusedRow(page)).toBe(7);
});

test('single-table page: k with nothing focused also enters on row 0', async ({ page }) => {
  await page.keyboard.press('k');
  expect(await focusedRow(page)).toBe(0);
});

test('single-table page: first j/ArrowDown from thead (no row visited yet) lands on row 0', async ({ page }) => {
  await page.evaluate(() => {
    document.querySelector('#t').insertAdjacentHTML('afterbegin',
      '<thead><tr><th><button id="sort-btn" type="button">Sort</button></th></tr></thead>');
  });
  await page.locator('#sort-btn').focus();
  await page.keyboard.press('j');
  expect(await focusedRow(page)).toBe(0);

  // Fresh reload to verify ArrowDown from thead with activeIndex === -1 too.
  await page.reload();
  await expect(page.locator('#t-row-0')).toHaveAttribute('data-table-expand-bound', 'true');
  await page.evaluate(() => {
    document.querySelector('#t').insertAdjacentHTML('afterbegin',
      '<thead><tr><th><button id="sort-btn" type="button">Sort</button></th></tr></thead>');
  });
  await page.locator('#sort-btn').focus();
  await page.keyboard.press('ArrowDown');
  expect(await focusedRow(page)).toBe(0);
});

// Issue #333: ArrowDown / ArrowUp only move the row cursor when focus is already inside the table;
// otherwise they must not call preventDefault() or steal native page scrolling.
test('single-table page: unfocused ArrowDown/ArrowUp do not steal focus or page scroll', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 300 });
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '2000px';
    document.body.appendChild(spacer);
    window.__arrowEvents = [];
    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        window.__arrowEvents.push({ key: e.key, defaultPrevented: e.defaultPrevented });
      }
    });
  });

  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.keyboard.press('ArrowDown');
  expect(await focusedRow(page)).toBeNull();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  const scrolledDown = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('ArrowUp');
  expect(await focusedRow(page)).toBeNull();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(scrolledDown);

  expect(await page.evaluate(() => window.__arrowEvents)).toEqual([
    { key: 'ArrowDown', defaultPrevented: false },
    { key: 'ArrowUp', defaultPrevented: false },
  ]);
});
