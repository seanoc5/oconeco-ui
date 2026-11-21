const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Covers menu-active-edge.css (oconeco-ui#52): the active menu item renders a 4px left stripe in
// --menu-active-edge; other items do not; with the token unset the stripe is transparent.

const shadow = (page, sel) => page.locator(sel).evaluate((el) => getComputedStyle(el).boxShadow);

test.beforeEach(async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('menu-active-edge.html', testInfo));
});

test('aria-current item renders a 4px stripe in the logo colour', async ({ page }) => {
  expect(await shadow(page, '#current')).toBe('rgb(90, 172, 31) 4px 0px 0px 0px inset');
});

test('.active item (Bootstrap markup) renders the same stripe', async ({ page }) => {
  expect(await shadow(page, '#bs')).toBe('rgb(90, 172, 31) 4px 0px 0px 0px inset');
});

test('non-active item has no stripe', async ({ page }) => {
  expect(await shadow(page, '#plain')).toBe('none');
});

test('stripe is transparent when the app has not set the token', async ({ page }) => {
  expect(await shadow(page, '#untokened-current')).toContain('rgba(0, 0, 0, 0)');
});

test('stripe does not shift the item text', async ({ page }) => {
  const left = (sel) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().left);
  expect(await left('#current')).toBe(await left('#plain'));
});
