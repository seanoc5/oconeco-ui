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

// Loads the fixture at a large-screen width and records every PUT split.js sends instead of sending it.
async function setup(page, testInfo, width = 1280) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(fixtureUrl('split.html', testInfo));
  await page.evaluate(() => {
    window.__saves = [];
    window.fetch = (url, opts) => { window.__saves.push({ url, method: opts.method, body: JSON.parse(opts.body) }); return Promise.resolve({}); };
  });
  return { saves: () => page.evaluate(() => window.__saves) };
}

const startWidth = (page) => page.evaluate(() => document.getElementById('start').getBoundingClientRect().width);

test('the server-rendered width applies before any script runs', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  expect(await startWidth(page)).toBe(600);
});

test('dragging the handle moves the column, clamps, and saves once on release', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  const box = await page.locator('#handle').boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(450, box.y + 5, { steps: 4 });
  await page.mouse.move(400, box.y + 5, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '40');
  expect(await startWidth(page)).toBe(400);
  // Past the 30% floor: clamps.
  const box2 = await page.locator('#handle').boundingBox();
  await page.mouse.move(box2.x + 5, box2.y + 5);
  await page.mouse.down();
  await page.mouse.move(50, box2.y + 5, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '30');
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', widthPct: 40 } },
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', widthPct: 30 } },
  ]);
});

test('arrow keys step 2%, Home/End jump to the bounds, and the save is debounced to one', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.focus('#handle');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '64');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '62');
  await page.waitForTimeout(600);
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', widthPct: 62 } },
  ]);
  await page.keyboard.press('End');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '80');
  await page.keyboard.press('Home');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '30');
  expect(await startWidth(page)).toBe(300);
});

test('double-click resets to the default and saves it', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.dblclick('#handle');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '70');
  expect(await startWidth(page)).toBe(700);
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', widthPct: 70 } },
  ]);
});

test('below lg the keys do nothing and nothing is saved', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo, 800);
  await page.evaluate(() => document.getElementById('handle').focus());
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '60');
  await page.waitForTimeout(500);
  expect(await s.saves()).toEqual([]);
});

test('a splitter swapped in by htmx works too', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.evaluate(() => {
    const t = document.getElementById('swap-target');
    t.innerHTML = '<div id="row2" data-oc-split="cols2" data-oc-split-default="50" style="display:flex;width:1000px;--oc-split-start:50%">'
      + '<div data-oc-split-start style="flex:0 0 var(--oc-split-start)">a</div>'
      + '<div id="h2" data-oc-split-handle role="separator" tabindex="0" aria-valuenow="50" style="width:10px"></div><div style="flex:1">b</div></div>';
    window.htmx.process(t);
  });
  await page.focus('#h2');
  await page.keyboard.press('End');
  await expect(page.locator('#h2')).toHaveAttribute('aria-valuenow', '80');
  await page.waitForTimeout(600);
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols2', widthPct: 80 } },
  ]);
});

// ---- collapsing the right rail (oconeco-ui#338) ---------------------------------------------

const isOpen = (page) => page.locator('#row').getAttribute('data-oc-split-open');

for (const width of [1440, 1280]) {
  test(`at ${width}px the toggle collapses and restores the rail, saves open, and the main column fills the row`, async ({ page }, testInfo) => {
    const s = await setup(page, testInfo, width);
    const toggleBefore = await page.locator('#toggle').boundingBox();
    await page.click('#toggle');
    expect(await isOpen(page)).toBe('false');
    await expect(page.locator('#rest')).toBeHidden();
    expect(await startWidth(page)).toBeCloseTo(990, 0); // 1000px row minus the 10px handle
    await expect(page.locator('#toggle')).toHaveAttribute('aria-expanded', 'false');
    // Stationary: the same box open or closed.
    expect(await page.locator('#toggle').boundingBox()).toEqual(toggleBefore);
    await page.click('#toggle');
    expect(await isOpen(page)).toBe('true');
    expect(await startWidth(page)).toBe(600); // width survives the round trip
    expect(await s.saves()).toEqual([
      { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', open: false } },
      { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', open: true } },
    ]);
  });
}

test('Alt+Backslash toggles the rail, but not while typing', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.keyboard.press('Alt+Backslash');
  expect(await isOpen(page)).toBe('false');
  await page.keyboard.press('Alt+Backslash');
  expect(await isOpen(page)).toBe('true');
  await page.focus('#typing');
  await page.keyboard.press('Alt+Backslash');
  expect(await isOpen(page)).toBe('true');
  expect((await s.saves()).map((x) => x.body.open)).toEqual([false, true]);
});

test('Enter on the focused separator collapses and restores; arrows do nothing while collapsed', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.focus('#handle');
  await page.keyboard.press('Enter');
  expect(await isOpen(page)).toBe('false');
  await expect(page.locator('#handle')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '60');
  await page.keyboard.press('Enter');
  expect(await isOpen(page)).toBe('true');
});

test('while collapsed a click on the handle restores; open, a plain click does not collapse', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.click('#handle');
  expect(await isOpen(page)).toBe('true');
  await page.click('#toggle');
  expect(await isOpen(page)).toBe('false');
  await page.click('#handle');
  expect(await isOpen(page)).toBe('true');
});

test('a chevron click collapses an open rail', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.click('#chevb'); // second row's chevron: still drives the shared id
  expect(await isOpen(page)).toBe('false');
});

test('rows sharing a split id stay in step on width and open state', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.focus('#handle');
  await page.keyboard.press('End');
  await expect(page.locator('#handleb')).toHaveAttribute('aria-valuenow', '80');
  expect(await page.evaluate(() => document.getElementById('startb').getBoundingClientRect().width)).toBe(800);
  await page.keyboard.press('Enter');
  await expect(page.locator('#restb')).toBeHidden();
  expect(await page.locator('#rowb').getAttribute('data-oc-split-open')).toBe('false');
  await page.click('#handleb');
  await expect(page.locator('#rest')).toBeVisible();
  expect(await isOpen(page)).toBe('true');
});

test('every change fires oconeco:layout-change', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.evaluate(() => { window.__layout = []; document.addEventListener('oconeco:layout-change', (e) => window.__layout.push(e.detail)); });
  await page.click('#toggle');
  await page.focus('#handle');
  await page.click('#toggle');
  await page.focus('#handle');
  await page.keyboard.press('ArrowRight');
  const seen = await page.evaluate(() => window.__layout);
  expect(seen[0]).toMatchObject({ splitId: 'cols', open: false });
  expect(seen[1]).toMatchObject({ splitId: 'cols', open: true });
  expect(seen[seen.length - 1]).toMatchObject({ open: true, widthPct: 62 });
});

test('narrow (stacked) viewport: shortcut and handle do nothing and nothing is saved', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo, 800);
  await page.keyboard.press('Alt+Backslash');
  expect(await isOpen(page)).toBe('true');
  await page.evaluate(() => document.getElementById('handle').focus());
  await page.keyboard.press('Enter');
  expect(await isOpen(page)).toBe('true');
  expect(await s.saves()).toEqual([]);
});
