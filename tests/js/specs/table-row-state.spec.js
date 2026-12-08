const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Issue #178: hover = light tint, selected (keyboard cursor / last clicked row) = heavy tint plus a
// 3px accent bar; the expand cue is a muted chevron that turns when the row opens.
const THEMES_CSS = path.join(__dirname, '..', '..', '..', 'oconeco-ui-lib', 'src', 'main',
  'resources', 'static', 'oconeco', 'css', 'themes.css');

test('every theme block defines --row-hover and --row-selected', () => {
  const css = fs.readFileSync(THEMES_CSS, 'utf8');
  const blocks = [...css.matchAll(/^\[data-theme="([a-z-]+)"\] \{([^}]*)\}/gm)];
  const themes = blocks.filter((b) => /--page:/.test(b[2]));
  expect(themes.length).toBeGreaterThanOrEqual(9);
  for (const [, id, body] of themes) {
    expect(body, `theme ${id}`).toMatch(/--row-hover:\s*#[0-9A-Fa-f]{6};/);
    expect(body, `theme ${id}`).toMatch(/--row-selected:\s*#[0-9A-Fa-f]{6};/);
  }
});

test.describe('row states in the browser', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    page.on('pageerror', (e) => { throw e; });
    await page.goto(fixtureUrl('table-row-state.html', testInfo));
    await page.addStyleTag({ path: THEMES_CSS });
    await expect(page.locator('#t-row-1')).toHaveAttribute('data-table-expand-bound', 'true');
  });

  const bg = (page, n) => page.locator(`#t-row-${n}`).evaluate((el) => getComputedStyle(el).backgroundColor);
  const bar = (page, n) => page.locator(`#t-row-${n}`).evaluate((el) => getComputedStyle(el).boxShadow);

  test('hover and selected rows compute different backgrounds; only selected has the bar', async ({ page }) => {
    const plain = await bg(page, 3);
    await page.locator('#t-row-2').hover();
    const hover = await bg(page, 2);
    expect(await bar(page, 2)).toBe('none');
    await page.locator('#t-row-1').focus();           // keyboard cursor row = selected
    await page.mouse.move(0, 0);
    const selected = await bg(page, 1);
    expect(hover).not.toBe(plain);
    expect(selected).not.toBe(hover);
    expect(selected).not.toBe(plain);
    expect(await bar(page, 1)).toContain('3px');
  });

  test('hovering the selected row keeps the selected look; selection moves with the cursor', async ({ page }) => {
    await page.locator('#t-row-1').focus();
    const selected = await bg(page, 1);
    await page.locator('#t-row-1').hover();
    expect(await bg(page, 1)).toBe(selected);
    await page.keyboard.press('j');
    await expect(page.locator('#t-row-2')).toHaveAttribute('data-selected', 'true');
    await expect(page.locator('#t-row-1')).not.toHaveAttribute('data-selected', 'true');
  });

  test('a clicked row stays selected after focus leaves; the chevron turns when it opens', async ({ page }) => {
    const chev = page.locator('#t-row-2 [data-expand-chevron]');
    await expect(chev).toHaveText('▸');
    expect(await chev.evaluate((el) => getComputedStyle(el).opacity)).toBe('0.6');
    await page.locator('#t-row-2 .lbl').click();
    await expect(page.locator('#t-row-2')).toHaveAttribute('data-selected', 'true');
    await expect(page.locator('#t-row-2')).toHaveAttribute('data-expanded', 'true');
    expect(await chev.evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await expect(page.locator('#t-row-2')).toHaveAttribute('data-selected', 'true');
  });
  test('only the cursor row has the bar: an open row that is not selected gets none', async ({ page }) => {
    await page.locator('#t-row-1 .lbl').click();      // open + select A
    await expect(page.locator('#t-row-1')).toHaveAttribute('data-expanded', 'true');
    await page.keyboard.press('j');                   // cursor moves to B
    await expect(page.locator('#t-row-2')).toHaveAttribute('data-selected', 'true');
    await expect(page.locator('#t-row-1')).toHaveAttribute('data-expanded', 'true');
    expect(await bar(page, 2)).toContain('3px');
    expect(await bar(page, 1)).toBe('none');
    expect(await bar(page, 3)).toBe('none');
  });

  test('selection survives an htmx-style swap of the rows', async ({ page }) => {
    await page.locator('#t-row-2 .lbl').click();
    await expect(page.locator('#t-row-2')).toHaveAttribute('data-selected', 'true');
    // Re-render the tbody from scratch (no data-selected / data-expanded), as a polled redraw does.
    await page.evaluate(() => {
      const tb = document.querySelector('#t tbody');
      tb.innerHTML = tb.innerHTML.replace(/ data-selected="true"/g, '').replace(/data-expanded="true"/g, 'data-expanded="false"');
      document.body.dispatchEvent(new CustomEvent('htmx:load', { bubbles: true, detail: { elt: tb } }));
    });
    await expect(page.locator('#t-row-2')).toHaveAttribute('data-selected', 'true');
    await expect(page.locator('#t-row-1')).not.toHaveAttribute('data-selected', 'true');
    expect(await bar(page, 2)).toContain('3px');
  });
});
