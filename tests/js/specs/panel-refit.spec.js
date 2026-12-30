const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

// oconeco-ui#335: panels measured while hidden are refit when something reveals them.
for (const eventName of ['oconeco:tab-show', 'oconeco:frame-change', 'oconeco:header-pin']) {
  test(`a panel in a hidden tab is fitted on ${eventName}`, async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('panel-refit.html', testInfo));
    await expect(page.locator('#in-tab-body')).toHaveJSProperty('style.maxHeight', '');
    await page.evaluate((name) => {
      document.getElementById('tab-b').hidden = false;
      document.getElementById('tab-b').dispatchEvent(new CustomEvent(name, { bubbles: true }));
    }, eventName);
    await expect.poll(() => page.evaluate(() => document.getElementById('in-tab-body').style.maxHeight)).toMatch(/px$/);
  });
}
