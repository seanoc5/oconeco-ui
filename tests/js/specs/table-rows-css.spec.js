const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Computed-style checks of the real table-rows.css on oc-row / oc-cell / oc-row-chevron (oconeco-ui#411).
test.beforeEach(async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('table-row-css.html', testInfo));
});

const css = (page, sel, prop) => page.locator(sel).evaluate((el, p) => getComputedStyle(el)[p], prop);
const token = (page, probe) => css(page, probe, 'backgroundColor');

test('hover tints a plain row', async ({ page }) => {
  const hover = await token(page, '#probe-hover');
  expect(await css(page, '#r-plain', 'backgroundColor')).not.toBe(hover);
  await page.locator('#r-plain').hover();
  expect(await css(page, '#r-plain', 'backgroundColor')).toBe(hover);
});

test('selected row has the selected tint and a 4px accent edge; hover does not replace the tint', async ({ page }) => {
  const sel = await token(page, '#probe-selected');
  const accent = await css(page, '#probe-accent', 'color');
  expect(await css(page, '#r-sel', 'backgroundColor')).toBe(sel);
  const shadow = await css(page, '#r-sel', 'boxShadow');
  expect(shadow).toContain(accent);
  expect(shadow).toMatch(/inset/);
  expect(shadow).toMatch(/4px 0px 0px 0px/);
  await page.locator('#r-sel').hover();
  expect(await css(page, '#r-sel', 'backgroundColor')).toBe(sel);
});

test('expanded row, not selected, has the hover tint without hovering', async ({ page }) => {
  expect(await css(page, '#r-exp', 'backgroundColor')).toBe(await token(page, '#probe-hover'));
});

test('keyboard focus shows a 2px accent outline, inset', async ({ page }) => {
  const accent = await css(page, '#probe-accent', 'color');
  expect(await css(page, '#r-plain', 'outlineStyle')).toBe('none');
  await page.keyboard.press('Tab'); // switch to keyboard modality so :focus-visible matches
  await page.locator('#r-plain').focus();
  expect(await css(page, '#r-plain', 'outlineStyle')).toBe('solid');
  expect(await css(page, '#r-plain', 'outlineWidth')).toBe('2px');
  expect(await css(page, '#r-plain', 'outlineColor')).toBe(accent);
  expect(await css(page, '#r-plain', 'outlineOffset')).toBe('-2px');
});

test('cell padding: 4px/12px by default, --cell-py from the page, narrower sides on the pop-out cell', async ({ page }) => {
  expect(await css(page, '#c-plain', 'paddingTop')).toBe('4px');
  expect(await css(page, '#c-plain', 'paddingBottom')).toBe('4px');
  expect(await css(page, '#c-plain', 'paddingLeft')).toBe('12px');
  expect(await css(page, '#c-plain', 'paddingRight')).toBe('12px');
  expect(await css(page, '#c-py', 'paddingTop')).toBe('10px');
  expect(await css(page, '#c-py', 'paddingBottom')).toBe('10px');
  expect(await css(page, '#c-py', 'paddingLeft')).toBe('12px');
  expect(await css(page, '#c-popout', 'paddingTop')).toBe('4px');
  expect(await css(page, '#c-popout', 'paddingLeft')).toBe('4px');
  expect(await css(page, '#c-popout', 'paddingRight')).toBe('4px');
});

test('chevron: dim at rest, bright on hover and selected, quarter turn when expanded', async ({ page }) => {
  expect(await css(page, '#chev-plain', 'opacity')).toBe('0.6');
  expect(await css(page, '#chev-plain', 'transform')).toBe('none');
  await page.locator('#r-plain').hover();
  await expect.poll(() => css(page, '#chev-plain', 'opacity')).toBe('1');
  await page.mouse.move(0, 0);
  expect(await css(page, '#chev-sel', 'opacity')).toBe('1');
  expect(await css(page, '#chev-exp', 'opacity')).toBe('1');
  // rotate(90deg) -> matrix(cos,sin,-sin,cos,0,0) ~ matrix(0, 1, -1, 0, 0, 0); the 150ms transition may still be running
  await expect.poll(() => css(page, '#chev-exp', 'transform')).toMatch(/^matrix\(6\.1\d*e-17, 1, -1, 6\.1\d*e-17, 0, 0\)$|^matrix\(0, 1, -1, 0, 0, 0\)$/);
});
