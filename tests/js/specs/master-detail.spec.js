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

const XL_WIDE = { width: 1440, height: 900 };
const XL = { width: 1280, height: 800 };
const BELOW_XL = { width: 1024, height: 768 };

// Loads the fixture and records every PUT to the prefs URL instead of sending it. `saved` stands in
// for the server rendering the row from PanelState on a reload.
async function open(page, testInfo, viewport, saved) {
  await page.setViewportSize(viewport);
  const q = saved ? '&saved=' + encodeURIComponent(JSON.stringify(saved)) : '';
  await page.goto(fixtureUrl('master-detail.html', testInfo) + q);
  await page.evaluate(() => {
    window.__saves = [];
    window.fetch = (url, opts) => { window.__saves.push(JSON.parse(opts.body)); return Promise.resolve({}); };
  });
  return { saves: () => page.evaluate(() => window.__saves) };
}

const box = (page, sel) => page.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; });
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const focusOn = (page) => page.click('#focus');

for (const vp of [XL_WIDE, XL]) {
  test(`focus mode at ${vp.width}px hides menu and rail and puts list and details side by side`, async ({ page }, testInfo) => {
    await open(page, testInfo, vp);
    // Normal view: stacked, no handle, no toggle.
    const list0 = await box(page, '#list');
    const det0 = await box(page, '#details-card');
    expect(det0.y).toBeGreaterThan(list0.y + list0.h - 1);
    await expect(page.locator('#handle')).toBeHidden();
    await expect(page.locator('#toggle')).toBeHidden();

    await focusOn(page);
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page.locator('#rail')).toBeHidden();
    await expect(page.locator('#handle')).toBeVisible();
    await expect(page.locator('#toggle')).toBeVisible();
    const list = await box(page, '#list');
    const det = await box(page, '#details-card');
    expect(det.x).toBeGreaterThanOrEqual(list.x + list.w);
    expect(Math.abs(det.y - list.y)).toBeLessThan(2);
    expect(await noOverflow(page)).toBe(true);
  });
}

test('dragging the handle in focus mode moves the list width and saves it', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, XL_WIDE);
  await focusOn(page);
  const main = await box(page, '#md');
  const h = await box(page, '#handle');
  await page.mouse.move(h.x + 5, h.y + 100);
  await page.mouse.down();
  await page.mouse.move(main.x + main.w * 0.4, h.y + 100, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '40');
  const list = await box(page, '#list');
  expect(Math.abs(list.w - main.w * 0.4)).toBeLessThan(3);
  expect(await s.saves()).toEqual([{ panelId: 'lens-md', widthPct: 40 }]);
});

test('the toggle stacks the details under the list without reloading them, and saves the choice', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, XL_WIDE);
  // Stands in for the table's HTMX details-panel load (file:// fixtures cannot make Firefox XHRs).
  await page.evaluate(() => { document.getElementById('details').innerHTML = '<p id="loaded">row 7 details</p>'; });
  await page.evaluate(() => { document.getElementById('loaded').__same = true; });
  await focusOn(page);
  await expect(page.locator('#toggle')).toHaveText('Details below list');
  await expect(page.locator('#toggle')).not.toHaveAttribute('aria-pressed', /.*/);

  await page.click('#toggle');
  await expect(page.locator('#md')).toHaveAttribute('data-oc-md-placement', 'below');
  await expect(page.locator('#toggle')).not.toHaveAttribute('aria-pressed', /.*/);
  await expect(page.locator('#toggle')).toHaveText('Details next to list');
  await expect(page.locator('#handle')).toBeHidden();
  const list = await box(page, '#list');
  const det = await box(page, '#details-card');
  expect(det.y).toBeGreaterThanOrEqual(list.y + list.h);
  expect(det.w).toBe(list.w);
  // The very same node, still loaded.
  expect(await page.evaluate(() => document.getElementById('loaded').__same === true)).toBe(true);
  await expect(page.locator('#loaded')).toBeVisible();

  await page.click('#toggle');
  await expect(page.locator('#md')).toHaveAttribute('data-oc-md-placement', 'next-to');
  await expect(page.locator('#handle')).toBeVisible();
  expect(await page.evaluate(() => document.getElementById('loaded').__same === true)).toBe(true);
  expect(await s.saves()).toEqual([
    { panelId: 'lens-md', placement: 'below' },
    { panelId: 'lens-md', placement: 'next-to' },
  ]);
});

test('Alt+Shift+Backslash flips the placement in focus mode only', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, XL_WIDE);
  await page.keyboard.press('Alt+Shift+Backslash');
  expect(await s.saves()).toEqual([]); // normal view: nothing
  await focusOn(page);
  await page.keyboard.press('Alt+Shift+Backslash');
  await expect(page.locator('#md')).toHaveAttribute('data-oc-md-placement', 'below');
  expect(await s.saves()).toEqual([{ panelId: 'lens-md', placement: 'below' }]);
});

test('a saved placement and width come back after a reload', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, XL_WIDE);
  await focusOn(page);
  await page.click('#toggle');
  await page.click('#toggle'); // back to next-to, so the width applies
  const saved = await s.saves();
  expect(saved.at(-1)).toEqual({ panelId: 'lens-md', placement: 'next-to' });

  // Reload as the server would render it: below + 35%.
  await open(page, testInfo, XL_WIDE, [{ panelId: 'lens-md', placement: 'below' }, { panelId: 'lens-md', widthPct: 35 }]);
  await expect(page.locator('#md')).toHaveAttribute('data-oc-md-placement', 'below');
  await expect(page.locator('#toggle')).toHaveText('Details next to list');
  await focusOn(page);
  const list = await box(page, '#list');
  const det = await box(page, '#details-card');
  expect(det.y).toBeGreaterThanOrEqual(list.y + list.h); // still stacked in focus mode

  await page.click('#toggle');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '35');
  const main = await box(page, '#md');
  const l2 = await box(page, '#list');
  expect(Math.abs(l2.w - main.w * 0.35)).toBeLessThan(3);
});

test('below xl the details always stack, with no handle, no toggle and no sideways overflow', async ({ page }, testInfo) => {
  await open(page, testInfo, BELOW_XL);
  await focusOn(page); // lg+ so focus mode itself works at 1024px
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#handle')).toBeHidden();
  await expect(page.locator('#toggle')).toBeHidden();
  const list = await box(page, '#list');
  const det = await box(page, '#details-card');
  expect(det.y).toBeGreaterThanOrEqual(list.y + list.h);
  expect(await noOverflow(page)).toBe(true);
});

test('exiting focus mode stacks the details again and keeps the saved placement', async ({ page }, testInfo) => {
  await open(page, testInfo, XL_WIDE);
  await focusOn(page);
  await page.click('#unfocus');
  await expect(page.locator('#handle')).toBeHidden();
  await expect(page.locator('#md')).toHaveAttribute('data-oc-md-placement', 'next-to');
  const list = await box(page, '#list');
  const det = await box(page, '#details-card');
  expect(det.y).toBeGreaterThanOrEqual(list.y + list.h);
});

// ---- folding the details with the handle's arrow or Enter (focus mode, side by side) ----------------

const opens = (s) => s.saves().then((a) => a.filter((x) => 'open' in x));

for (const how of ['arrow', 'Enter']) {
  test(`the handle's ${how} folds and unfolds the details card side by side in focus mode`, async ({ page }, testInfo) => {
    const s = await open(page, testInfo, XL_WIDE);
    await focusOn(page);
    const fold = async () => {
      if (how === 'arrow') await page.click('#chevron');
      else { await page.focus('#handle'); await page.keyboard.press('Enter'); }
    };
    const full = await box(page, '#md');
    await fold();
    await expect(page.locator('#details-card')).toBeHidden();
    await expect(page.locator('#handle')).toBeVisible();
    await expect(page.locator('#handle')).toHaveAttribute('aria-expanded', 'false');
    const list = await box(page, '#list');
    expect(Math.abs(list.w - full.w)).toBeLessThan(40); // the list takes the row (minus the handle)
    expect(await noOverflow(page)).toBe(true);

    await fold();
    await expect(page.locator('#details-card')).toBeVisible();
    await expect(page.locator('#handle')).toHaveAttribute('aria-expanded', 'true');
    const l2 = await box(page, '#list');
    const d2 = await box(page, '#details-card');
    expect(d2.x).toBeGreaterThanOrEqual(l2.x + l2.w);
    expect(await opens(s)).toEqual([{ panelId: 'lens-md', open: false }, { panelId: 'lens-md', open: true }]);
  });
}

test('the handle can be dragged right after a reload, and after an unfold', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, XL_WIDE, [{ panelId: 'lens-md', widthPct: 50 }]);
  await focusOn(page);
  await page.click('#chevron');
  await page.click('#chevron'); // fold, then unfold
  const main = await box(page, '#md');
  const h = await box(page, '#handle');
  await page.mouse.move(h.x + 5, h.y + 100);
  await page.mouse.down();
  await page.mouse.move(main.x + main.w * 0.4, h.y + 100, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '40');
  expect((await s.saves()).at(-1)).toEqual({ panelId: 'lens-md', widthPct: 40 });
});

test('a fold saved earlier never hides the details in the normal view', async ({ page }, testInfo) => {
  await open(page, testInfo, XL_WIDE, [{ panelId: 'lens-md', open: false }]);
  await expect(page.locator('#details-card')).toBeVisible();
  await focusOn(page);
  await expect(page.locator('#details-card')).toBeHidden(); // side by side and folded: the handle restores it
  await page.click('#chevron');
  await expect(page.locator('#details-card')).toBeVisible();
});

test('leaving focus mode while folded shows the details again', async ({ page }, testInfo) => {
  await open(page, testInfo, XL_WIDE);
  await focusOn(page);
  await page.click('#chevron');
  await expect(page.locator('#details-card')).toBeHidden();
  await page.click('#unfocus');
  await expect(page.locator('#details-card')).toBeVisible();
  await focusOn(page); // and focus mode again: still folded, the handle still works
  await expect(page.locator('#details-card')).toBeHidden();
  await page.click('#chevron');
  await expect(page.locator('#details-card')).toBeVisible();
});

test('switching to "below" while folded shows the details, and back to next-to folds them again', async ({ page }, testInfo) => {
  await open(page, testInfo, XL_WIDE);
  await focusOn(page);
  await page.click('#chevron');
  await expect(page.locator('#details-card')).toBeHidden();
  await page.keyboard.press('Alt+Shift+Backslash'); // the toggle lives in the folded card; the key is the way
  await expect(page.locator('#md')).toHaveAttribute('data-oc-md-placement', 'below');
  await expect(page.locator('#details-card')).toBeVisible();
  await page.click('#toggle');
  await expect(page.locator('#md')).toHaveAttribute('data-oc-md-placement', 'next-to');
  await expect(page.locator('#details-card')).toBeHidden();
});

test('a fold saved earlier never hides the details below xl or with placement "below"', async ({ page }, testInfo) => {
  await open(page, testInfo, BELOW_XL, [{ panelId: 'lens-md', open: false }]);
  await focusOn(page);
  await expect(page.locator('#details-card')).toBeVisible();
  await open(page, testInfo, XL_WIDE, [{ panelId: 'lens-md', open: false }, { panelId: 'lens-md', placement: 'below' }]);
  await focusOn(page);
  await expect(page.locator('#details-card')).toBeVisible();
});

test('a resize from wide to below xl while folded shows the details', async ({ page }, testInfo) => {
  await open(page, testInfo, XL_WIDE);
  await focusOn(page);
  await page.click('#chevron');
  await expect(page.locator('#details-card')).toBeHidden();
  await page.setViewportSize(BELOW_XL);
  await expect(page.locator('#details-card')).toBeVisible();
});
