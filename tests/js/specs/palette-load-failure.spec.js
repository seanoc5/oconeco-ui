const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Issue #416: when /api/nav/palette fails, the palette says so at the top (shared error style) and Try again
// fetches once more without a page reload. The empty list is never kept.
const ENTRIES = [{ id: 'scr', name: 'Concept Builder', route: '/concepts/builder', summary: 'Walk nodes' }];

async function open(page, testInfo, failures) {
  // failures: the outcomes for the first requests, in order ('network' | status number); later requests succeed.
  const queue = failures.slice();
  const counter = { n: 0 };
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/nav/palette') {
      counter.n += 1;
      const next = queue.shift();
      if (next === 'network') return route.abort('connectionrefused');
      if (typeof next === 'number') return route.fulfill({ status: next, body: '' });
      if (next === 'html') return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Sign in</body></html>' });
      if (next === 'redirect-login') return route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Please sign in</body></html>' });
      return route.fulfill({ json: { entries: ENTRIES }, headers: { ETag: '"v1"' } });
    }
    if (path === '/login') return route.fulfill({ status: 200, contentType: 'text/html', headers: { 'Access-Control-Allow-Origin': '*' }, body: '<html><body>Please sign in</body></html>' });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=browse');
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  return counter;
}

const failed = (page) => page.locator('#command-palette-load-failed');
const retry = (page) => page.locator('#command-palette-load-retry');

for (const [label, outcome, message] of [
  ['network failure', 'network', /Can’t reach the server/],
  ['500', 500, /server had a problem/],
  ['401', 401, /You’re signed out/],
]) {
  test(`${label}: message shown, Try again loads the list without a reload`, async ({ page }, testInfo) => {
    const counter = await open(page, testInfo, [outcome]);
    await page.keyboard.press('Control+K');
    await expect(failed(page)).toContainText(message);
    await expect(failed(page)).toHaveAttribute('role', 'alert');
    await expect(retry(page)).toHaveText('Try again');
    if (outcome === 401) {
      await expect(failed(page).locator('a')).toHaveAttribute('href', '/login');
    }
    await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(0);
    await retry(page).click();
    await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(1);
    await expect(failed(page)).toHaveCount(0);
    expect(counter.n).toBe(2);
  });
}

test('the empty list is not kept: closing and reopening fetches again', async ({ page }, testInfo) => {
  const counter = await open(page, testInfo, [500]);
  await page.keyboard.press('Control+K');
  await expect(failed(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+K');
  await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(1);
  await expect(failed(page)).toHaveCount(0);
  expect(counter.n).toBe(2);
});

test('Try again failing again keeps the message', async ({ page }, testInfo) => {
  await open(page, testInfo, [500, 500]);
  await page.keyboard.press('Control+K');
  await retry(page).click();
  await expect(failed(page)).toContainText(/server had a problem/);
  await expect(retry(page)).toBeVisible();
});

test('a 200 that is not JSON says the server had a problem, never "Can\'t reach"', async ({ page }, testInfo) => {
  await open(page, testInfo, ['html']);
  await page.keyboard.press('Control+K');
  await expect(failed(page)).toContainText(/server had a problem/);
  await expect(failed(page)).not.toContainText(/reach the server/);
  await expect(failed(page).locator('a')).toHaveCount(0);
});

test('a reply redirected to the login page shows the signed-out notice with Sign in', async ({ page }, testInfo) => {
  // A file:// fixture cannot follow a real cross-origin redirect, so mark the (HTML) reply the way a browser would after one.
  await page.addInitScript(() => {
    const realFetch = window.fetch;
    window.fetch = async (...args) => {
      const response = await realFetch(...args);
      if (String(args[0]).includes('/api/nav/palette') && !response.headers.get('ETag')) {
        Object.defineProperty(response, 'redirected', { value: true });
        Object.defineProperty(response, 'url', { value: 'http://localhost/login?next=%2F' });
      }
      return response;
    };
  });
  await open(page, testInfo, ['redirect-login']);
  await page.keyboard.press('Control+K');
  await expect(failed(page)).toContainText(/You’re signed out/);
  await expect(failed(page).locator('a')).toHaveAttribute('href', '/login');
});

test('Enter in the search box runs Try again while the failure row shows', async ({ page }, testInfo) => {
  const counter = await open(page, testInfo, [500]);
  await page.keyboard.press('Control+K');
  await expect(failed(page)).toContainText(/or press Enter/);
  await page.keyboard.press('Enter');
  await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(1);
  await expect(failed(page)).toHaveCount(0);
  expect(counter.n).toBe(2);
});

test('Sign in stays visible when the session is signed out and Try again then fails with a 500', async ({ page }, testInfo) => {
  await open(page, testInfo, [401, 500]);
  await page.keyboard.press('Control+K');
  await retry(page).click();
  await expect(failed(page)).toContainText(/server had a problem/);
  await expect(failed(page).locator('a')).toHaveAttribute('href', '/login');
});

test('with a Resume row selected the hint is absent and Enter opens that row, not Try again', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const a = document.createElement('a');
      a.id = 'header-resume-link';
      a.href = '/resume-target';
      a.textContent = 'Concept Builder';
      a.hidden = true;
      document.body.appendChild(a);
    });
  });
  const counter = await open(page, testInfo, [500]);
  await page.keyboard.press('Control+K');
  await expect(failed(page)).toContainText(/server had a problem/);
  await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(1);
  await expect(failed(page).getByText('or press Enter')).toBeHidden();
  const navigated = page.waitForRequest(/resume-target/, { timeout: 3000 }).then(() => true, () => false);
  await page.keyboard.press('Enter');
  expect(await navigated).toBe(true);
  expect(counter.n).toBe(1);
});

test('with no rows the hint shows and Enter retries', async ({ page }, testInfo) => {
  const counter = await open(page, testInfo, [500]);
  await page.keyboard.press('Control+K');
  await expect(failed(page)).toContainText(/or press Enter/);
  await page.keyboard.press('Enter');
  await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(1);
  expect(counter.n).toBe(2);
});
