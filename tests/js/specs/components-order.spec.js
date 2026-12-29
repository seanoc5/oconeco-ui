// components.css loaded after themes.css and before the app's utility stylesheet (oconeco-ui#394):
// utilities the templates add to these controls must still win, and the plain button keeps its
// 24px target and keyboard focus ring.
const path = require('path');
const { pathToFileURL } = require('url');
const { test, expect } = require('@playwright/test');

// Only the htmx-2.0.11 project runs it: nothing here depends on htmx.
test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'htmx-2.0.11', 'css check is htmx independent'); });

const url = pathToFileURL(path.join(__dirname, '..', 'fixtures', 'components-order.html')).href;

test('utility classes win over components.css when it loads first', async ({ page }) => {
  await page.goto(url);
  const q = await page.locator('#quiet').evaluate((el) => {
    const s = getComputedStyle(el);
    return { size: s.fontSize, left: s.paddingLeft, right: s.paddingRight };
  });
  expect(q).toEqual({ size: '12px', left: '4px', right: '4px' });
});

test('a plain btn-secondary is at least 24px high and shows a focus ring on keyboard focus', async ({ page }) => {
  await page.goto(url);
  const btn = page.locator('#secondary');
  const box = await btn.boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(24);
  await page.keyboard.press('Tab'); // first Tab lands on #quiet
  await page.keyboard.press('Tab');
  await expect(btn).toBeFocused();
  const ring = await btn.evaluate((el) => {
    const s = getComputedStyle(el);
    return { style: s.outlineStyle, width: s.outlineWidth };
  });
  expect(ring).toEqual({ style: 'solid', width: '2px' });
});
