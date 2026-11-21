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

// Loads the fixture and records every PUT panel.js sends instead of sending it.
async function setup(page, testInfo) {
  await page.goto(fixtureUrl('panel.html', testInfo));
  await page.evaluate(() => {
    window.__saves = [];
    window.fetch = (url, opts) => { window.__saves.push({ url, method: opts.method, body: JSON.parse(opts.body) }); return Promise.resolve({}); };
  });
  return { saves: () => page.evaluate(() => window.__saves) };
}

test('toggle collapses and reopens the body and saves each change', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.click('#t1');
  await expect(page.locator('#p1-body')).toBeHidden();
  await expect(page.locator('#t1')).toHaveAttribute('aria-expanded', 'false');
  await page.click('#t1');
  await expect(page.locator('#p1-body')).toBeVisible();
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'p1', open: false } },
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'p1', open: true } },
  ]);
});

test('keyboard: Enter and Space on the toggle work (native button)', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.focus('#t1');
  await page.keyboard.press('Enter');
  await expect(page.locator('#p1-body')).toBeHidden();
  await page.keyboard.press(' ');
  await expect(page.locator('#p1-body')).toBeVisible();
});

test('a resize drag saves the new height once, a plain click saves nothing', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.click('#p1-body');
  await page.evaluate(() => {
    const b = document.getElementById('p1-body');
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    b.style.height = '240px';
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  });
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'p1', heightPx: 240 } },
  ]);
});

test('a panel swapped in by htmx toggles too, and nothing is saved without the meta', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.evaluate(() => {
    document.querySelector('meta[name="oconeco-panel-prefs-url"]').remove();
    const t = document.getElementById('swap-target');
    t.innerHTML = '<section id="p2" data-panel><button type="button" id="t2" data-panel-toggle aria-expanded="true" aria-controls="p2-body">v</button><div id="p2-body" data-panel-body>two</div></section>';
    window.htmx.process(t);
  });
  await page.click('#t2');
  await expect(page.locator('#p2-body')).toBeHidden();
  expect(await s.saves()).toEqual([]);
});
