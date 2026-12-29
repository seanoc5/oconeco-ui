// components.css in a CSS layer (oconeco-ui#394): the fixture stands in for a Tailwind 4 app (layer order
// line, a base-layer button reset, utilities in the utilities layer). Whether components.css loads first
// or last, utilities must beat it and it must beat the base reset.
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');

// Only the htmx-2.0.11 project runs it: nothing here depends on htmx.
test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'htmx-2.0.11', 'css check is htmx independent'); });

const base = pathToFileURL(path.join(__dirname, '..', 'fixtures', 'components-order.html')).href;

for (const order of ['first', 'last']) {
  const url = `${base}?order=${order}`;

  test(`components.css loaded ${order}: utility classes still win`, async ({ page }) => {
    await page.goto(url);
    const q = await page.locator('#quiet').evaluate((el) => {
      const s = getComputedStyle(el);
      return { size: s.fontSize, left: s.paddingLeft, right: s.paddingRight };
    });
    expect(q).toEqual({ size: '12px', left: '4px', right: '4px' });
  });

  test(`components.css loaded ${order}: a plain btn-secondary keeps its padding, border and height`, async ({ page }) => {
    await page.goto(url);
    const btn = page.locator('#secondary');
    const s = await btn.evaluate((el) => {
      const c = getComputedStyle(el);
      return { left: c.paddingLeft, top: c.paddingTop, border: c.borderTopWidth, style: c.borderTopStyle, bg: c.backgroundColor };
    });
    expect(s.left).toBe('12px');
    expect(s.top).toBe('4px');
    expect(s.border).toBe('1px');
    expect(s.style).toBe('solid');
    expect(s.bg).not.toBe('rgba(0, 0, 0, 0)'); // the base reset's transparent must not win
    expect((await btn.boundingBox()).height).toBeGreaterThanOrEqual(24);
  });

  test(`components.css loaded ${order}: keyboard focus shows a 2px ring`, async ({ page }) => {
    await page.goto(url);
    const btn = page.locator('#secondary');
    await page.keyboard.press('Tab'); // first Tab lands on #quiet
    await page.keyboard.press('Tab');
    await expect(btn).toBeFocused();
    const ring = await btn.evaluate((el) => {
      const s = getComputedStyle(el);
      return { style: s.outlineStyle, width: s.outlineWidth };
    });
    expect(ring).toEqual({ style: 'solid', width: '2px' });
  });
}
