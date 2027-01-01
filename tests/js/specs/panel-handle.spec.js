const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// oconeco-ui#339: natural height for small panels, a bottom separator handle on the primary table,
// Shift+Arrow on the chevron for other scrolling panels, viewport-trimmed saved heights and the
// clearHeight reset. The fixture is fit-viewport.html (primary table, long text, short text, ...).

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function open(page, testInfo, size = { width: 1280, height: 800 }) {
  await page.setViewportSize(size);
  await page.goto(fixtureUrl('fit-viewport.html', testInfo));
  await page.evaluate(() => {
    window.__saves = [];
    window.fetch = (u, o) => { window.__saves.push(JSON.parse(o.body)); return Promise.resolve({}); };
    const m = document.createElement('meta'); m.name = 'oconeco-panel-prefs-url'; m.content = '/p'; document.head.appendChild(m);
  });
  await settle(page);
}

const saves = (page) => page.evaluate(() => window.__saves);
const bodyH = (page, id) => page.evaluate((i) => document.getElementById(i + '-body').offsetHeight, id);
const handle = (page, id) => page.locator('#' + id + ' > [data-panel-handle]');

test('the primary table gets a 24px separator handle with its value wired; other panels get none', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const h = handle(page, 'primary');
  await expect(h).toHaveAttribute('role', 'separator');
  await expect(h).toHaveAttribute('tabindex', '0');
  await expect(h).toHaveAttribute('aria-controls', 'primary-body');
  expect((await h.boundingBox()).height).toBe(24);
  expect(Number(await h.getAttribute('aria-valuenow'))).toBe(await bodyH(page, 'primary'));
  await expect(handle(page, 'text')).toHaveCount(0);
  await expect(handle(page, 'second')).toHaveCount(0);
  // one scroller: the table scrolls, the card body does not
  const sc = await page.evaluate(() => {
    const b = document.getElementById('primary-body');
    return { body: b.scrollHeight > b.clientHeight + 1, grip: getComputedStyle(b).resize };
  });
  expect(sc.body).toBe(false);
  expect(sc.grip).toBe('none');
});

test('a short panel is natural height: nothing to scroll, no grip', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const r = await page.evaluate(() => {
    const b = document.getElementById('short-body');
    return { resize: getComputedStyle(b).resize, maxHeight: b.style.maxHeight, scrolls: b.scrollHeight > b.clientHeight };
  });
  expect(r).toEqual({ resize: 'none', maxHeight: '', scrolls: false });
});

test('ArrowUp / ArrowDown on the handle resize by 24px, update the value and save once settled', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const before = await bodyH(page, 'primary');
  const h = handle(page, 'primary');
  await h.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  expect(await bodyH(page, 'primary')).toBe(before - 48);
  expect(Number(await h.getAttribute('aria-valuenow'))).toBe(before - 48);
  await expect.poll(() => saves(page)).toEqual([{ panelId: 'primary', heightPx: before - 48 }]);
  await page.keyboard.press('ArrowDown');
  expect(await bodyH(page, 'primary')).toBe(before - 24);
});

test('a click toggles fitted and the last height; a double-click resets and sends clearHeight', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const fitted = await bodyH(page, 'primary');
  const h = handle(page, 'primary');
  await h.focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await saves(page)).length).toBe(1);
  await h.click();
  await expect.poll(() => bodyH(page, 'primary')).toBe(fitted);              // back to fitted
  expect((await saves(page)).pop()).toEqual({ panelId: 'primary', clearHeight: true });
  await h.click();
  await expect.poll(() => bodyH(page, 'primary')).toBe(fitted - 24);         // and to the last height
  expect((await saves(page)).pop()).toEqual({ panelId: 'primary', heightPx: fitted - 24 });
  await h.dblclick();
  await expect.poll(() => bodyH(page, 'primary')).toBe(fitted);
  expect((await saves(page)).pop()).toEqual({ panelId: 'primary', clearHeight: true });
  expect(await page.evaluate(() => document.getElementById('primary-body').style.height)).toBe('');
});

test('dragging the handle resizes and saves the height once', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const fitted = await bodyH(page, 'primary');
  const box = await handle(page, 'primary').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 12 - 100, { steps: 5 });
  await page.mouse.up();
  expect(await bodyH(page, 'primary')).toBe(fitted - 100);
  expect(await saves(page)).toEqual([{ panelId: 'primary', heightPx: fitted - 100 }]);
});

test('Shift+ArrowDown / Shift+ArrowUp on the chevron resizes a long panel; a short one ignores it', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const before = await bodyH(page, 'text');
  await page.locator('#text [data-panel-toggle]').focus();
  await page.keyboard.press('Shift+ArrowUp');
  expect(await bodyH(page, 'text')).toBe(before - 48);
  await expect.poll(() => saves(page)).toEqual([{ panelId: 'text', heightPx: before - 48 }]);
  const short = await bodyH(page, 'short');
  await page.locator('#short [data-panel-toggle]').focus();
  await page.keyboard.press('Shift+ArrowUp');
  expect(await bodyH(page, 'short')).toBe(short);
});

test('Reset layout sends clearHeight for each panel that has a height and returns it to the fit', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => window.oconecoPanelResetLayout());
  await settle(page);
  expect(await saves(page)).toEqual([{ panelId: 'saved', clearHeight: true }]);
  expect(await page.evaluate(() => document.getElementById('saved-body').style.height)).toBe('');
  const b = await page.evaluate(() => document.getElementById('saved').offsetHeight);
  expect(b).toBeLessThanOrEqual(Math.floor(800 * 0.95) + 1);
});

test('trimming a saved height on a small window writes nothing to the server', async ({ page }, testInfo) => {
  await open(page, testInfo, { width: 1280, height: 800 });
  await page.setViewportSize({ width: 1280, height: 700 });
  await settle(page);
  await page.waitForTimeout(300);
  expect(await saves(page)).toEqual([]);
});
