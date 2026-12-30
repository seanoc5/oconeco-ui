const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Table body text size and row height follow the density tokens (oconeco-ui#343, UI-TBL-07).
// Default tables must not change size in any app: compact is 14px, or the app's --text-sm when that is larger.
test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-density.html', testInfo));
});

const px = (page, sel, prop) => page.locator(sel).evaluate((el, p) => parseFloat(getComputedStyle(el)[p]), prop);
const rowH = (page) => page.locator('#clip').evaluate((el) => el.getBoundingClientRect().height);
const setDensity = (page, v) => page.evaluate((d) => { if (d) document.documentElement.dataset.density = d; else delete document.documentElement.dataset.density; }, v);
const appTextSm = (page) => page.addStyleTag({ content: ':root { --text-sm: 0.9375rem; }' });

test('default: 14px text, 28px rows, same as main', async ({ page }) => {
  expect(await px(page, '#cell', 'fontSize')).toBe(14);
  expect(await px(page, '#main', 'fontSize')).toBe(14);
  expect(await rowH(page)).toBe(28);
});

test('compact: same as default', async ({ page }) => {
  await setDensity(page, 'compact');
  expect(await px(page, '#cell', 'fontSize')).toBe(14);
  expect(await rowH(page)).toBe(28);
});

test('an app with --text-sm at 15px keeps 15px, not 14px', async ({ page }) => {
  await appTextSm(page);
  expect(await px(page, '#main', 'fontSize')).toBe(15);
  expect(await px(page, '#cell', 'fontSize')).toBe(15);
  expect(await rowH(page)).toBe(28);
});

test('comfortable: 15px and 34px rows; 16px when the app --text-sm is 15px', async ({ page }) => {
  await setDensity(page, 'comfortable');
  expect(await px(page, '#cell', 'fontSize')).toBe(15);
  expect(await rowH(page)).toBe(34);
  await appTextSm(page);
  const comfy = await px(page, '#cell', 'fontSize');
  expect(comfy).toBe(16);
  await setDensity(page, 'compact');
  expect(comfy).toBeGreaterThan(await px(page, '#cell', 'fontSize'));
});

test('an app :root override wins, whether its stylesheet loads before or after frame.css', async ({ page }) => {
  await page.addStyleTag({ content: ':root { --table-fs: 17px; }' });
  expect(await px(page, '#cell', 'fontSize')).toBe(17);
  await setDensity(page, 'comfortable');
  expect(await px(page, '#cell', 'fontSize')).toBe(17);
  await page.evaluate(() => { const l = document.querySelector('link'); document.head.appendChild(l.cloneNode()); l.remove(); });
  await page.waitForFunction(() => document.styleSheets.length >= 2 && [...document.styleSheets].every((s) => { try { return s.cssRules.length > 0; } catch (e) { return true; } }));
  expect(await px(page, '#cell', 'fontSize')).toBe(17);
});

test('a wrapped cell keeps the line height text-sm gave it', async ({ page }) => {
  expect(await px(page, '#wrapped', 'lineHeight')).toBeCloseTo(await px(page, '#wrapped-main', 'lineHeight'), 2);
  const h = (sel) => page.locator(sel).evaluate((el) => el.getBoundingClientRect().height);
  expect(await h('#wrapped')).toBe(await h('#wrapped-main'));
  await appTextSm(page);
  expect(await px(page, '#wrapped', 'lineHeight')).toBeCloseTo(await px(page, '#wrapped-main', 'lineHeight'), 2);
});
