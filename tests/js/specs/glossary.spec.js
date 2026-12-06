const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Issue #158: Glossary mode ("=" prefix) looks a term up on Enter only (GET /api/v1/glossary?q=), never while typing.

async function open(page, testInfo, handler) {
  const glossary = [];
  await page.route('**/api/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/glossary') {
      glossary.push(url.searchParams.get('q'));
      return handler(route, glossary.length);
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=glossary');
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  return glossary;
}

async function typeTerm(page, term) {
  await page.keyboard.press('Control+K');
  await page.keyboard.type('=' + term);
  await expect(page.locator('#command-palette-mode-chip')).toContainText('Glossary');
  await expect(page.locator('#command-palette-results [role="option"]')).toContainText('Define: ' + term);
  await page.waitForTimeout(700); // longer than any typing debounce: still no request
}

const results = (page) => page.locator('#command-palette-results');

test('concepts: rows render, one request on Enter and none while typing; Enter opens the entry url', async ({ page }, testInfo) => {
  const calls = await open(page, testInfo, (route) => route.fulfill({ json: {
    query: 'yoga', source: 'concepts',
    entries: [{ label: 'Yoga', hierarchy: 'Practice', definition: 'A discipline of body and mind', url: '/concepts/42' }] } }));
  await typeTerm(page, 'yoga');
  expect(calls).toHaveLength(0);
  await page.keyboard.press('Enter');
  await expect(results(page)).toContainText('A discipline of body and mind');
  await expect(results(page)).toContainText('Yoga');
  expect(calls).toEqual(['yoga']);
  const nav = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes('/concepts/42'));
  await page.keyboard.press('Enter');
  expect(new URL((await nav).url()).pathname).toBe('/concepts/42');
  expect(calls).toHaveLength(1);
});

test('llm: the definition shows under the "not curated" notice', async ({ page }, testInfo) => {
  const calls = await open(page, testInfo, (route) => route.fulfill({ json: {
    query: 'asana', source: 'llm', entries: [],
    llmDefinition: 'A posture held in yoga.', llmNotice: 'Not curated: written by an LLM.' } }));
  await typeTerm(page, 'asana');
  expect(calls).toHaveLength(0);
  await page.keyboard.press('Enter');
  await expect(results(page)).toContainText('A posture held in yoga.');
  await expect(results(page)).toContainText('Not curated: written by an LLM.');
  expect(calls).toEqual(['asana']);
});

test('none: the notice shows', async ({ page }, testInfo) => {
  const calls = await open(page, testInfo, (route) => route.fulfill({ json: {
    query: 'zzz', source: 'none', entries: [], notice: 'Nothing defines zzz here.' } }));
  await typeTerm(page, 'zzz');
  expect(calls).toHaveLength(0);
  await page.keyboard.press('Enter');
  await expect(results(page)).toContainText('Nothing defines zzz here.');
  expect(calls).toEqual(['zzz']);
});

test('HTTP error: message shown, a Retry row stays selectable and Enter sends one more request', async ({ page }, testInfo) => {
  const calls = await open(page, testInfo, (route, n) => n === 1
    ? route.fulfill({ status: 500, body: 'boom' })
    : route.fulfill({ json: { query: 'yoga', source: 'none', entries: [], notice: 'Nothing defines yoga here.' } }));
  await typeTerm(page, 'yoga');
  expect(calls).toHaveLength(0);
  await page.keyboard.press('Enter');
  await expect(results(page)).toContainText('Glossary is unavailable');
  await expect(page.locator('#command-palette-results [role="option"]')).toContainText('Retry: yoga');
  expect(calls).toEqual(['yoga']);
  await page.keyboard.press('Enter');
  await expect(results(page)).toContainText('Nothing defines yoga here.');
  expect(calls).toEqual(['yoga', 'yoga']);
});
