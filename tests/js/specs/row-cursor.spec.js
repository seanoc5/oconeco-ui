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

// Tripwire (issue #162): multi-table cursor entry must not change a one-table page. With nothing
// focused, j already acted on the page's one table and lands on row 1 (moveCursor from "no row"),
// not row 0 -- the multi-table entry rule (first row) must not leak into this path. The last row is
// a hard stop: there is no next table to hand off to.
test('single-table page: j with nothing focused behaves as before; the last row is a hard stop', async ({ page }) => {
  await page.keyboard.press('j');
  expect(await focusedRow(page)).toBe(1);
  await page.locator('#t-row-7').focus();
  await page.keyboard.press('j');
  expect(await focusedRow(page)).toBe(7);
});
