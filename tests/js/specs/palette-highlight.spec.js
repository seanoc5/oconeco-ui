// oconeco-ui#231: typed text is highlighted (<mark>) in palette rows, in a real page. The pure matching
// is covered by tests/js/palette-highlight.test.js; this spec pins the DOM it produces.
// Set PALETTE_HIGHLIGHT_SHOTS=<dir> to write light and night screenshots of the highlighted rows.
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
  { id: 'scr', name: 'Settings overview', route: '/settings', summary: 'All settings', sectionName: 'Admin' },
  { id: 'act', kind: 'ACTION', name: 'Reset settings', route: '/settings', parentName: 'Settings overview',
    summary: 'Back to defaults', highlight: 'reset-btn', sectionName: 'Admin' },
];

const LONG = 'Annual report of the regional agricultural statistics office covering many unrelated topics before it finally mentions the zebra herd census results';

const RECORDS = [
  { type: 'TOPIC', id: 1, title: 'Settings migration plan', route: '/topics/1' },
  { type: 'TOPIC', id: 2, title: 'Long-term programme document', code: '850A', route: '/topics/2' },
  { type: 'TOPIC', id: 3, title: 'Quarterly review', route: '/topics/3', matchedField: 'notes',
    snippet: 'the old settings were archived last spring', context: 'Topic' },
  { type: 'TOPIC', id: 4, title: LONG, route: '/topics/4' },
  { type: 'TOPIC', id: 5, title: 'Fish <b>bold</b> & chips settings', route: '/topics/5' },
];

const CONTENT = [{ key: 'content', label: 'Documents', count: 1, items: [
  { title: 'Settings guide', snippet: 'How to change settings safely', url: '/content/3', channel: 2, code: '850A' },
] }];

async function open(page, testInfo, features, records) {
  await page.route('**/api/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/nav/palette') return route.fulfill({ json: { entries: ENTRIES, entityJump: true }, headers: { ETag: '"v1"' } });
    if (p === '/api/nav/palette/entities' || p === '/api/nav/palette/entities/shorthand') return route.fulfill({ json: { status: 'ok', results: records || RECORDS } });
    if (p === '/api/v1/query/omnibar') return route.fulfill({ json: { verdict: 'search', groups: CONTENT } });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=' + encodeURIComponent(features || 'jump'));
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
}

const rowWith = (page, text) => page.locator('#command-palette-results li[role="option"]', { hasText: text }).first();

test('page row and action row mark the typed word', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('settings');
  const screen = page.locator('#command-palette-results li[role="option"]:not([data-action-id])').first();
  await expect(screen.locator('mark')).toHaveText(['Settings']);
  const action = page.locator('[data-action-id="act"]');
  await expect(action.locator('mark').first()).toHaveText('settings');
});

test('a record row marks the typed word in its title', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('migration');
  const row = rowWith(page, 'Settings migration plan');
  await expect(row.locator('mark')).toHaveText(['migration']);
});

test('a content row marks the word in its title and its snippet', async ({ page }, testInfo) => {
  await open(page, testInfo, 'search jump');
  await page.keyboard.press('Control+K');
  await page.keyboard.type('#settings');
  const row = rowWith(page, 'Settings guide');
  await expect(row.locator('mark')).toHaveText(['Settings', 'settings']);
});

test('the code chip is its own marked element and uses the content colour, not the muted one', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('850a');
  const row = rowWith(page, 'Long-term programme document');
  const chip = row.locator('[data-code-chip]');
  await expect(chip).toHaveText('850A');
  await expect(chip.locator('mark')).toHaveText(['850A']);
  await expect(chip).toHaveClass(/(^|\s)text-ink(\s|$)/);
  await expect(chip).not.toHaveClass(/text-ink-muted/);
  // the title itself does not contain the code, so no mark in it
  await expect(row.locator('mark')).toHaveCount(1);
});

test('a hidden-field match shows a muted snippet line with the word marked', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('archived');
  const row = rowWith(page, 'Quarterly review');
  const line = row.locator('[data-match-line]');
  await expect(line).toContainText('the old settings were');
  await expect(line.locator('mark')).toHaveText(['archived']);
  await expect(line).toHaveClass(/text-ink-muted/); // metadata, so muted is right here
});

test('a long title whose match is past the cut shows a middle window with ellipses', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('zebra');
  const row = rowWith(page, 'zebra herd');
  const text = (await row.locator('.font-medium').first().textContent()) || '';
  expect(text.startsWith('… ')).toBe(true);
  expect(text).not.toContain('Annual report');
  expect(text.length).toBeLessThan(LONG.length);
  await expect(row.locator('mark')).toHaveText(['zebra']);
});

test('shorthand: `t settings` marks only the searched text, not the type letter, and long titles keep their window', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('>'); // freeze Command mode: the jump shorthand is only recognised there
  await page.keyboard.type('t settings');
  const row = rowWith(page, 'Settings migration plan');
  await expect(row.locator('mark')).toHaveText(['Settings']);
  // Replace the query: the long title must still be cut to a window around the real match.
  await page.keyboard.press('Control+A');
  await page.keyboard.type('t zebra');
  const long = rowWith(page, 'zebra herd');
  const text = (await long.locator('.font-medium').first().textContent()) || '';
  expect(text.startsWith('… ')).toBe(true);
  expect(text).not.toContain('Annual report');
  await expect(long.locator('mark')).toHaveText(['zebra']);
});

test('a server title containing <b> shows as text, never as markup', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('bold');
  const row = rowWith(page, 'chips settings');
  await expect(row.locator('b')).toHaveCount(0);
  await expect(row.locator('.font-medium').first()).toHaveText('Fish <b>bold</b> & chips settings');
  await expect(row.locator('mark')).toHaveText(['bold']);
});

// Screenshots for the PR: highlighted rows in a light theme and in night. The fixture has no Tailwind
// build, so the few utility classes the rows use are mapped to the theme tokens by hand.
test('screenshots of highlighted rows (light and night)', async ({ page }, testInfo) => {
  test.skip(!process.env.PALETTE_HIGHLIGHT_SHOTS, 'set PALETTE_HIGHLIGHT_SHOTS=<dir>');
  const path = require('path');
  const themes = path.join(__dirname, '..', '..', '..', 'oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css');
  await open(page, testInfo, 'search jump');
  await page.addStyleTag({ path: themes });
  await page.addStyleTag({ content: `
    body { background: var(--page); color: var(--ink); font: 14px system-ui, sans-serif; padding: 16px; }
    .hidden { display: none; } #command-palette-results { list-style: none; margin: 0; padding: 0; width: 640px; background: var(--surface); border: 1px solid var(--line); }
    #command-palette-results li { display: flex; justify-content: space-between; gap: 8px; padding: 6px 10px; }
    #command-palette-input { width: 640px; padding: 6px; background: var(--surface); color: var(--ink); border: 1px solid var(--line); }
    .min-w-0 { min-width: 0 } .flex { display: flex } .flex-col { flex-direction: column } .items-center { align-items: center } .gap-2 { gap: 8px }
    .truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap } .font-medium { font-weight: 500 } .font-mono { font-family: monospace } .flex-shrink-0 { flex-shrink: 0 }
    .text-xs { font-size: 12px } .px-1 { padding: 0 4px } .rounded-sm { border-radius: 2px }
    .bg-warn-soft { background: var(--warn-soft) } .bg-surface-2 { background: var(--surface-2) } .text-ink { color: var(--ink) } .text-ink-muted { color: var(--ink-muted) }
    .text-gray-900 { color: var(--ink) } .text-gray-400 { color: var(--ink-muted) } .text-accent { color: var(--accent) }
    mark { color: var(--ink) }` });
  await page.keyboard.press('Control+K');
  await page.keyboard.type('settings');
  await expect(rowWith(page, 'Quarterly review')).toBeVisible();
  const out = process.env.PALETTE_HIGHLIGHT_SHOTS;
  for (const [theme, file] of [['public-record-blue', 'palette-highlight-light.png'], ['night', 'palette-highlight-night.png']]) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    await page.locator('body').screenshot({ path: path.join(out, file) });
  }
});
