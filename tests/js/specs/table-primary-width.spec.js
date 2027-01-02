const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Primary column width (issue #507): the percentage is the preferred width, primaryColumnMinWidthRem the floor.
// Measured in a real browser because `table-layout:fixed` ignores min-width on a <th>, so that rendering puts the
// floor on the <table> (floor / percent) instead. When the floor does not fit the window, the scroll wrapper
// scrolls sideways; the other columns keep their own widths and nothing shrinks below its floor.
const FLOOR = 24 * 16; // 24rem at the 16px root size

const widthOf = (page, id) => page.locator('#' + id).evaluate((el) => el.getBoundingClientRect().width);
const scrolls = (page, id) => page.locator('#' + id).evaluate((el) => el.scrollWidth > el.clientWidth + 1);

async function open(page, testInfo, width) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(fixtureUrl('table-primary-width.html', testInfo));
}

for (const mode of ['ol', 'fx']) {
  const label = mode === 'ol' ? 'one-line rows' : 'table-layout:fixed';

  test(`${label}: at 1024px the percentage alone is the preferred width, the floor alone holds, both keep the floor`, async ({ page }, testInfo) => {
    await open(page, testInfo, 1024);
    const wrapper = 1024 - 32 - 2;
    expect(await widthOf(page, `${mode}-pct-p`)).toBeCloseTo(0.3 * wrapper, -1); // ~298px: below the floor, no floor set
    expect(await widthOf(page, `${mode}-pct-p`)).toBeLessThan(FLOOR);
    expect(await widthOf(page, `${mode}-min-p`)).toBeGreaterThanOrEqual(FLOOR - 0.5);
    expect(await widthOf(page, `${mode}-both-p`)).toBeGreaterThanOrEqual(FLOOR - 0.5);
  });

  test(`${label}: in a wide window the percentage wins when it is above the floor, and nothing scrolls`, async ({ page }, testInfo) => {
    await open(page, testInfo, 1600);
    const wrapper = 1600 - 32 - 2;
    expect(await widthOf(page, `${mode}-both-p`)).toBeCloseTo(0.3 * wrapper, -1); // ~470px
    expect(await widthOf(page, `${mode}-both-p`)).toBeGreaterThan(FLOOR);
    expect(await scrolls(page, `w-${mode}-both`)).toBe(false);
  });

  test(`${label}: at phone width the floor holds and the table scrolls sideways`, async ({ page }, testInfo) => {
    await open(page, testInfo, 390);
    expect(await widthOf(page, `${mode}-both-p`)).toBeGreaterThanOrEqual(FLOOR - 0.5);
    expect(await widthOf(page, `${mode}-min-p`)).toBeGreaterThanOrEqual(FLOOR - 0.5);
    expect(await scrolls(page, `w-${mode}-both`)).toBe(true);
    // without a floor the percentage column just shrinks, as before
    expect(await widthOf(page, `${mode}-pct-p`)).toBeLessThan(FLOOR);
  });
}

test('table-layout:fixed: a th min-width alone is ignored, which is why the floor lives on the table', async ({ page }, testInfo) => {
  await open(page, testInfo, 1024);
  await page.locator('#fx-pct-p').evaluate((el) => { el.style.minWidth = '24rem'; });
  expect(await widthOf(page, 'fx-pct-p')).toBeLessThan(FLOOR);
});
