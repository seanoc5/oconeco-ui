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

const ENTRIES = [
  { id: 'a', name: 'Opportunities', route: '/opportunities', summary: 'Browse notices', sectionName: 'Data', keywords: 'notices contracts' },
  { id: 'b', name: 'Settings', route: '/settings', summary: 'Your settings', sectionName: 'Account', keywords: 'preferences' },
];

// Opens the fixture with the payload stubbed; counts every request the palette makes to an
// endpoint that only some apps have (Search, Ask, record jump, recent), so "off" means "never called".
async function open(page, testInfo, query) {
  const calls = [];
  await page.route('**/api/**', (route) => {
    const url = route.request().url();
    calls.push(new URL(url).pathname + ' ' + route.request().method());
    if (new URL(url).pathname === '/api/nav/palette') {
      return route.fulfill({ json: { entries: ENTRIES }, headers: { ETag: '"v1"' } });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.route('**/discover/**', (route) => { calls.push(new URL(route.request().url()).pathname); return route.fulfill({ status: 404, body: '' }); });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + (query || ''));
  // goto resolves on `load`, but htmx fires the body's htmx:load from a setTimeout(0) queued at DOMContentLoaded,
  // and the palette binds Ctrl+K, "/" and Tab inside that handler: under load a first keypress can beat it and hit a
  // page with no handlers. The palette fills the (empty in the fixture) mode chip just before it registers its keys,
  // so a filled chip means it is ready. Wait for that, not for a fixed time.
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  return { calls };
}

const ALL = '&features=search%20ask%20jump';
const BROWSE = '&features=browse';

test.describe('modes off (no data-omnibar-features): Command only', () => {
  test('Ctrl+K opens, typing finds a screen, no Search or Ask request is ever made', async ({ page }, testInfo) => {
    const { calls } = await open(page, testInfo);
    await page.keyboard.press('Control+K');
    await expect(page.locator('#command-palette-overlay')).not.toHaveClass(/hidden/);
    await page.keyboard.type('sett');
    await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(1);
    await expect(page.locator('#command-palette-results')).toContainText('Settings');
    // a query that matches no screen would make auto mode ask the router; with Search off it must not
    await page.locator('#command-palette-input').fill('zzzzzz nothing');
    await page.waitForTimeout(600);
    expect(calls.filter((c) => c.includes('/api/v1/query') || c.includes('/api/agent') || c.includes('/discover'))).toEqual([]);
    expect(calls.filter((c) => c.includes('/entities'))).toEqual([]);
  });

  test('a question-shaped query stays Command (no Ask verdict)', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.keyboard.press('Control+K');
    await page.keyboard.type('how do I change settings?');
    await expect(page.locator('#command-palette-mode-chip')).toHaveText('⌘ Command');
  });

  test('"?" and "#" are ordinary characters, not mode prefixes', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.keyboard.press('Control+K');
    await page.keyboard.type('?x');
    await expect(page.locator('#command-palette-input')).toHaveValue('?x');
    await page.locator('#command-palette-input').fill('#x');
    await page.locator('#command-palette-input').press('End');
    await expect(page.locator('#command-palette-input')).toHaveValue('#x');
    await expect(page.locator('#command-palette-mode-chip')).toHaveText('⌘ Command');
  });

  test('">" still freezes Command and is stripped', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.keyboard.press('Control+K');
    await page.keyboard.type('>sett');
    await expect(page.locator('#command-palette-input')).toHaveValue('sett');
  });

  test('Tab is an ordinary Tab: focus moves on and the list closes', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.keyboard.press('Control+K');
    await page.keyboard.press('Tab');
    await expect(page.locator('#command-palette-overlay')).toHaveClass(/hidden/);
    await expect(page.locator('#after')).toBeFocused();
  });

  test('Ctrl+J, Ctrl+Shift+F and "g f" are not bound', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
    await page.keyboard.press('Control+J');
    await expect(page.locator('#command-palette-overlay')).toHaveClass(/hidden/);
    await page.keyboard.press('g');
    await page.keyboard.press('f');
    await expect(page.locator('#command-palette-overlay')).toHaveClass(/hidden/);
    expect(await page.evaluate(() => document.getElementById('command-palette-web-toggle'))).toBeNull();
  });

  test('"/" and Ctrl+K still open it', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.keyboard.press('/');
    await expect(page.locator('#command-palette-overlay')).not.toHaveClass(/hidden/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#command-palette-overlay')).toHaveClass(/hidden/);
    await page.keyboard.press('Control+K');
    await expect(page.locator('#command-palette-overlay')).not.toHaveClass(/hidden/);
  });
});

test.describe('modes on (corpusminder lists search ask jump): unchanged behaviour', () => {
  test('"?" freezes Ask and "#" freezes Search, each stripped from the query', async ({ page }, testInfo) => {
    await open(page, testInfo, ALL);
    await page.keyboard.press('Control+K');
    await page.keyboard.type('?hello');
    await expect(page.locator('#command-palette-input')).toHaveValue('hello');
    await expect(page.locator('#command-palette-mode-chip')).toHaveText('✦ Ask');
    await page.locator('#command-palette-input').fill('#');
    await expect(page.locator('#command-palette-mode-chip')).toHaveText('⌕ Search');
  });

  test('Tab cycles Command, Search, Ask', async ({ page }, testInfo) => {
    await open(page, testInfo, ALL);
    await page.keyboard.press('Control+K');
    await expect(page.locator('#command-palette-mode-chip')).toHaveText('⌘ Command');
    await page.keyboard.press('Tab');
    await expect(page.locator('#command-palette-mode-chip')).toHaveText('⌕ Search');
    await page.keyboard.press('Tab');
    await expect(page.locator('#command-palette-mode-chip')).toHaveText('✦ Ask');
  });

  test('Ctrl+J opens Ask, and the Web toggle exists', async ({ page }, testInfo) => {
    await open(page, testInfo, ALL);
    await page.keyboard.press('Control+J');
    await expect(page.locator('#command-palette-mode-chip')).toHaveText('✦ Ask');
    expect(await page.evaluate(() => !!document.getElementById('command-palette-web-toggle'))).toBe(true);
  });

  test('a question-shaped query in auto mode picks Ask', async ({ page }, testInfo) => {
    await open(page, testInfo, ALL);
    await page.keyboard.press('/');
    await page.keyboard.type('how do I change settings?');
    await expect(page.locator('#command-palette-mode-chip')).toHaveText('✳ Anything: Ask');
  });

  test('"g f" opens Command frozen with "f " prefilled', async ({ page }, testInfo) => {
    await open(page, testInfo, ALL);
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
    await page.keyboard.press('g');
    await page.keyboard.press('f');
    await expect(page.locator('#command-palette-input')).toHaveValue('f ');
  });
});

test.describe('blank query', () => {
  test('without browse (corpusminder with no recents): opens to an empty list', async ({ page }, testInfo) => {
    await open(page, testInfo, ALL);
    await page.keyboard.press('Control+K');
    await expect(page.locator('#command-palette-overlay')).not.toHaveClass(/hidden/);
    await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(0);
  });

  test('with browse (SAMlytics): lists every screen in payload order, and typing still filters', async ({ page }, testInfo) => {
    await open(page, testInfo, BROWSE);
    await page.keyboard.press('Control+K');
    await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(2);
    await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Opportunities');
    await page.keyboard.type('sett');
    await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(1);
  });
});

test.describe('payload cache key', () => {
  test('defaults to the key corpusminder always used', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.keyboard.press('Control+K');
    await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(0);
    await page.keyboard.type('sett');
    await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(1);
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.indexOf("htmx") === -1))).toEqual(['corpusminder.nav.palette.v1']);
  });

  test('data-omnibar-storage-key gives each app its own key', async ({ page }, testInfo) => {
    await open(page, testInfo, '&key=samlytics.nav.palette.v1');
    await page.keyboard.press('Control+K');
    await page.keyboard.type('sett');
    await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(1);
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.indexOf("htmx") === -1))).toEqual(['samlytics.nav.palette.v1']);
  });
});
