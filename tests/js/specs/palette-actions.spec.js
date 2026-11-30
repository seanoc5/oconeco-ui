const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// corpusminder#3408: nav registry entries of kind ACTION are listed under "Actions" with their page;
// Enter opens route?ocHighlight=<id> and runs nothing.
const ENTRIES = [
  { id: 'scr', name: 'Concept Builder', route: '/concepts/builder', summary: 'Walk nodes and judge matches', sectionName: 'Research' },
  { id: 'act', kind: 'ACTION', name: 'Suggest refactor', route: '/concepts/builder', parentName: 'Concept Builder',
    summary: 'Ask the LLM how to split or move a node', keywords: 'refactor split llm', highlight: 'review-suggest-btn', requires: 'Select a node first' },
];

async function open(page, testInfo, features) {
  await page.route('**/api/**', (route) => {
    if (new URL(route.request().url()).pathname === '/api/nav/palette') {
      return route.fulfill({ json: { entries: ENTRIES }, headers: { ETag: '"v1"' } });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + (features || ''));
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
}

test('"refactor" lists the action under Actions with its page; Enter navigates with ocHighlight', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('refactor');
  const results = page.locator('#command-palette-results');
  await expect(results).toContainText('Actions');
  const row = page.locator('#command-palette-results [data-action-id="act"]');
  await expect(row).toContainText('Suggest refactor');
  await expect(row).toContainText('— Concept Builder');
  const nav = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes('ocHighlight='));
  await page.keyboard.press('Enter');
  const url = new URL((await nav).url());
  expect(url.pathname).toBe('/concepts/builder');
  expect(url.searchParams.get('ocHighlight')).toBe('review-suggest-btn');
  expect(url.searchParams.get('via')).toBe('PALETTE');
});

test('screens come first, the action follows under its own header', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('builder');
  const options = page.locator('#command-palette-results [role="option"]');
  await expect(options).toHaveCount(2);
  await expect(options.nth(0)).not.toHaveAttribute('data-action-id', /.*/);
  await expect(options.nth(1)).toHaveAttribute('data-action-id', 'act');
});

test('browse (blank query) lists screens only, not actions', async ({ page }, testInfo) => {
  await open(page, testInfo, '&features=browse');
  await page.keyboard.press('Control+K');
  const options = page.locator('#command-palette-results [role="option"]');
  await expect(options).toHaveCount(1);
  await expect(options.first()).toContainText('Concept Builder');
});
