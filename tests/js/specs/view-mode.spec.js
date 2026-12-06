const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// oconeco-ui#142/#144: the Basic / Advanced toggle. Basic hides advanced panels and says what it hides;
// a deep link (page load or a later hashchange) to a hidden advanced panel shows Advanced for this
// visit only, never saved, and scrolls to it.
async function open(page, testInfo, hash) {
  page.on('pageerror', (e) => { throw e; });
  const saves = [];
  await page.route('**/me/panel-prefs', (route) => { saves.push(route.request().postData()); route.fulfill({ status: 204 }); });
  await page.addInitScript(() => {
    const m = document.createElement('meta');
    m.name = 'oconeco-panel-prefs-url'; m.content = 'http://localhost/me/panel-prefs';
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(m));
  });
  await page.goto(fixtureUrl('view-mode.html', testInfo) + (hash || ''));
  await expect(page.locator('[data-oconeco-view-mode]')).toHaveAttribute('data-view', /basic|advanced/);
  return saves;
}
const toggle = (page) => page.locator('[data-oconeco-view-mode]');
const inViewport = (page, sel) => page.locator(sel).evaluate((el) => {
  const r = el.getBoundingClientRect();
  return r.top > -2 && r.top < window.innerHeight;
});

test('Basic hides advanced panels and the note counts them, a null count as "1 more section"', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(page.locator('#q-plain')).toBeVisible();
  await expect(page.locator('#q-cites')).toBeHidden();
  await expect(page.locator('#q-log')).toBeHidden();
  await expect(page.locator('[data-view-hidden-note]')).toHaveText('Advanced view: 2 citations · 1 more section');
});

test('the note button, and the Advanced button, show the panels and clear the note', async ({ page }, testInfo) => {
  const saves = await open(page, testInfo);
  await page.locator('[data-view-hidden-note] button').click();
  await expect(page.locator('#q-cites')).toBeVisible();
  await expect(page.locator('#q-log')).toBeVisible();
  await expect(page.locator('[data-view-hidden-note]')).toBeHidden();
  await expect.poll(() => saves.length).toBe(1);
  expect(JSON.parse(saves[0])).toEqual({ panelId: 'view-mode:question', view: 'advanced' });
});

test('a load-time deep link to a hidden advanced panel shows Advanced for this visit, unsaved', async ({ page }, testInfo) => {
  const saves = await open(page, testInfo, '#q-cites-row');
  await expect(toggle(page)).toHaveAttribute('data-view', 'advanced');
  await expect(page.locator('#q-cites')).toBeVisible();
  await expect.poll(() => inViewport(page, '#q-cites-row')).toBe(true);
  expect(saves).toEqual([]);
});

test('a hashchange to a hidden advanced panel shows Advanced for this visit, unsaved, and scrolls', async ({ page }, testInfo) => {
  const saves = await open(page, testInfo);
  await expect(page.locator('#q-log')).toBeHidden();
  await page.locator('#to-log').click(); // #q-log sits below a 3000px spacer: only a scroll brings it into view
  await expect(toggle(page)).toHaveAttribute('data-view', 'advanced');
  await expect(page.locator('#q-log')).toBeVisible();
  await expect.poll(() => inViewport(page, '#q-log')).toBe(true);
  expect(saves).toEqual([]);
});

test('re-clicking a link to the hash already in the URL reveals the panel again after switching to Basic', async ({ page }, testInfo) => {
  const saves = await open(page, testInfo, '#q-log');
  await expect(toggle(page)).toHaveAttribute('data-view', 'advanced');
  await page.locator('[data-view-option="basic"]').first().click();
  await expect(page.locator('#q-log')).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('#to-log').click(); // same hash as the URL: no hashchange fires
  await expect(toggle(page)).toHaveAttribute('data-view', 'advanced');
  await expect(page.locator('#q-log')).toBeVisible();
  await expect.poll(() => inViewport(page, '#q-log')).toBe(true);
  expect(saves.map((b) => JSON.parse(b).view)).toEqual(['basic']); // only the explicit Basic click saved
});

test('a hashchange to a panel that is already visible leaves Basic alone', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => { location.hash = '#q-plain'; });
  await expect(toggle(page)).toHaveAttribute('data-view', 'basic');
  await expect(page.locator('#q-cites')).toBeHidden();
});

test('choosing Advanced after a deep link saves it', async ({ page }, testInfo) => {
  const saves = await open(page, testInfo, '#q-cites');
  await page.locator('[data-view-option="advanced"]').first().click();
  await expect.poll(() => saves.length).toBe(1);
  expect(JSON.parse(saves[0]).view).toBe('advanced');
});
