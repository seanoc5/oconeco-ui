// Ask › All forums checkbox picker in the omnibar mode menu (oconeco-ui#154, corpusminder-spring#3797).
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
  { id: 'a', name: 'Settings', route: '/settings', summary: 'Your settings', sectionName: 'Account', keywords: 'preferences' },
];

const FORUMS = [
  { id: 10, label: 'Alpha' },
  { id: 11, label: 'Beta' },
  { id: 12, label: 'Gamma' },
];

const sse = (events) => events.map(([name, data]) => 'event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n').join('');

async function open(page, testInfo, opts = {}) {
  const log = { creates: [], forumCalls: 0 };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p === '/api/nav/palette') {
      return route.fulfill({ json: { entries: ENTRIES }, headers: { ETag: '"v1"' } });
    }
    if (p === '/api/agent/sessions/forums' && req.method() === 'GET') {
      log.forumCalls += 1;
      if (opts.forumsGate) { await opts.forumsGate; }
      if (opts.failForums) { return route.fulfill({ status: opts.failForums, body: '' }); }
      return route.fulfill({ json: opts.forums || FORUMS });
    }
    if (p === '/api/agent/sessions' && req.method() === 'POST') {
      log.creates.push(JSON.parse(req.postData()));
      return route.fulfill({ json: { sessionId: 's' + log.creates.length } });
    }
    if (/\/api\/agent\/sessions\/[^/]+\/events$/.test(p)) {
      return route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
        body: sse([['token', { content: 'Answer.' }], ['done', { status: 'DONE' }]]),
      });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  const features = opts.features !== undefined ? opts.features : 'search ask jump';
  const forumId = opts.forumId !== undefined ? opts.forumId : '12';
  let q = '&modemenu=1';
  if (features !== null) { q += '&features=' + encodeURIComponent(features); }
  if (forumId) { q += '&forumId=' + encodeURIComponent(forumId); }
  await page.goto(fixtureUrl('omnibar.html', testInfo) + q);
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  return log;
}

async function openPicker(page) {
  await page.locator('#command-palette-mode-chip').click();
  await expect(page.locator('#command-palette-mode-menu')).toBeVisible();
  await page.locator('[data-omnibar-mode="ask-all"]').click();
  await expect(page.locator('#omnibar-forum-picker')).toBeVisible();
}

async function submitTypedAsk(page, question) {
  const input = page.locator('#command-palette-input');
  await input.fill(question);
  await expect(page.locator('#command-palette-results [role="option"]')).toContainText('Ask: ' + question);
  await input.press('Enter');
}

test('ask-all menu item is enabled and "coming soon" text is removed when Ask mode is active', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const item = page.locator('#command-palette-mode-menu [data-omnibar-mode="ask-all"]');
  await expect(item).toBeEnabled();
  await expect(item).not.toHaveAttribute('disabled');
  await expect(item).not.toHaveAttribute('aria-disabled');
  await expect(item).not.toHaveAttribute('title');
  await expect(item).not.toContainText(/coming soon/i);
  await expect(item).toContainText('All forums');
  await expect(item).toHaveAttribute('role', 'menuitemradio');
  await expect(item).toHaveAttribute('aria-checked', 'false');
});

test('ask-all menu item reports aria-checked true once chosen and false again after switching away', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const item = page.locator('#command-palette-mode-menu [data-omnibar-mode="ask-all"]');
  await page.locator('#command-palette-mode-chip').click();
  await item.click();
  await expect(page.locator('#omnibar-forum-picker')).toBeVisible();
  await page.locator('#omnibar-forum-picker button', { hasText: 'Apply' }).click();
  await page.locator('#command-palette-mode-chip').click();
  await expect(item).toHaveAttribute('aria-checked', 'true');
  await page.locator('#command-palette-mode-menu [data-omnibar-mode="command"]').click();
  await page.locator('#command-palette-mode-chip').click();
  await expect(item).toHaveAttribute('aria-checked', 'false');
});

test('without Ask feature enabled, ask-all menu item stays disabled with "coming soon"', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search' });
  const item = page.locator('#command-palette-mode-menu [data-omnibar-mode="ask-all"]');
  await expect(item).toBeDisabled();
  await expect(item).toContainText(/coming soon/i);
  await expect(item).toHaveAttribute('role', 'menuitem');
});

test('opening Ask > All forums fetches readable forums, ticks all by default, and sends allForums:true, forumIds:[] without forumId', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, { forumId: '12' });
  await openPicker(page);

  const boxes = page.locator('#omnibar-forum-picker input[type="checkbox"]');
  await expect(boxes).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await expect(boxes.nth(i)).toBeChecked();
  }
  await expect(page.locator('#omnibar-forum-picker')).toContainText('Alpha');
  await expect(page.locator('#omnibar-forum-picker')).toContainText('Beta');
  await expect(page.locator('#omnibar-forum-picker')).toContainText('Gamma');
  const applyBtn = page.locator('#omnibar-forum-picker button', { hasText: 'Apply' });
  await expect(applyBtn).toBeEnabled();

  await applyBtn.click();
  await expect(page.locator('#command-palette-mode-chip')).toHaveText('✦ Ask');
  await expect(page.locator('#command-palette-overlay')).not.toHaveClass(/hidden/);

  await submitTypedAsk(page, 'What is across every forum?');
  await expect.poll(() => log.creates.length).toBe(1);
  expect(log.creates[0].task).toBe('What is across every forum?');
  expect(log.creates[0].allForums).toBe(true);
  expect(log.creates[0].forumIds).toEqual([]);
  expect('forumId' in log.creates[0]).toBe(false);
  expect('forumId' in (log.creates[0].pageContext || {})).toBe(false);
});

test('subset checked sends allForums:true with chosen forumIds and omits forumId', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, { forumId: '12' });
  await openPicker(page);

  const boxes = page.locator('#omnibar-forum-picker input[type="checkbox"]');
  await expect(boxes).toHaveCount(3);
  await boxes.nth(1).uncheck(); // untick Beta (11), keep Alpha (10) and Gamma (12)

  await page.locator('#omnibar-forum-picker button', { hasText: 'Apply' }).click();
  await submitTypedAsk(page, 'Compare Alpha and Gamma');

  await expect.poll(() => log.creates.length).toBe(1);
  expect(log.creates[0].allForums).toBe(true);
  expect(log.creates[0].forumIds).toEqual([10, 12]);
  expect('forumId' in log.creates[0]).toBe(false);
  expect('forumId' in (log.creates[0].pageContext || {})).toBe(false);
});

test('0 checked forums disables Apply so empty selection never submits as all forums', async ({ page }, testInfo) => {
  let releaseForums;
  const forumsGate = new Promise((r) => { releaseForums = r; });
  await open(page, testInfo, { forumsGate });
  await openPicker(page);

  const applyBtn = page.locator('#omnibar-forum-picker button', { hasText: 'Apply' });
  // Disabled while loading (0 checkboxes rendered yet)
  await expect(applyBtn).toBeDisabled();

  releaseForums();
  const boxes = page.locator('#omnibar-forum-picker input[type="checkbox"]');
  await expect(boxes).toHaveCount(3);
  await expect(applyBtn).toBeEnabled();

  await boxes.nth(0).uncheck();
  await boxes.nth(1).uncheck();
  await expect(applyBtn).toBeEnabled();
  await boxes.nth(2).uncheck();
  await expect(applyBtn).toBeDisabled();

  // Ticking one forum again re-enables Apply
  await boxes.nth(1).check();
  await expect(applyBtn).toBeEnabled();
});

test('failed forum fetch renders text-bad error token (never text-danger) and keeps Apply disabled', async ({ page }, testInfo) => {
  await open(page, testInfo, { failForums: 500 });
  await openPicker(page);

  const errEl = page.locator('#omnibar-forum-picker .text-bad');
  await expect(errEl).toHaveText('Failed to load forums');
  await expect(page.locator('#omnibar-forum-picker .text-danger')).toHaveCount(0);
  await expect(page.locator('#omnibar-forum-picker button', { hasText: 'Apply' })).toBeDisabled();
});

test('switching back to regular Ask (menu or shortcut) resets forumPickerSelected and sends top-level forumId without allForums', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, { forumId: '12' });

  // 1. Enter all-forums Ask with subset [10] and ask a question
  await openPicker(page);
  const boxes = page.locator('#omnibar-forum-picker input[type="checkbox"]');
  await expect(boxes).toHaveCount(3);
  await boxes.nth(1).uncheck();
  await boxes.nth(2).uncheck();
  await page.locator('#omnibar-forum-picker button', { hasText: 'Apply' }).click();
  await submitTypedAsk(page, 'First all-forums question');
  await expect.poll(() => log.creates.length).toBe(1);
  expect(log.creates[0].allForums).toBe(true);
  expect(log.creates[0].forumIds).toEqual([10]);
  await expect(page.locator('#omnibar-ask-scope [data-ask-scope-label]')).toHaveText('Alpha');

  // Close the side panel so we can use the header mode chip again
  await page.getByLabel('Close the Ask panel (Esc)').click();

  // 2. Pick regular single-forum Ask ("This forum or page") from the mode menu
  await page.locator('#command-palette-mode-chip').click();
  await expect(page.locator('#command-palette-mode-menu')).toBeVisible();
  await page.locator('#command-palette-mode-menu [data-omnibar-mode="ask"]').click();
  await submitTypedAsk(page, 'Second single-forum question');

  await expect.poll(() => log.creates.length).toBe(2);
  expect('allForums' in log.creates[1]).toBe(false);
  expect('forumIds' in log.creates[1]).toBe(false);
  expect(log.creates[1].forumId).toBe(12);
  expect(log.creates[1].pageContext.forumId).toBe(12);
  await expect(page.locator('#omnibar-ask-scope [data-ask-scope-label]')).toHaveText('Gamma');

  // 3. Re-enter all-forums Ask, then switch away via Ctrl+J (regular Ask shortcut) after closing omnibar
  await page.getByLabel('Close the Ask panel (Esc)').click();
  await openPicker(page);
  await expect(boxes).toHaveCount(3);
  // After reset, all boxes default to ticked again
  for (let i = 0; i < 3; i++) {
    await expect(boxes.nth(i)).toBeChecked();
  }
  await page.locator('#omnibar-forum-picker button', { hasText: 'Apply' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+J');
  await submitTypedAsk(page, 'Third question via Ctrl+J');

  await expect.poll(() => log.creates.length).toBe(3);
  expect('allForums' in log.creates[2]).toBe(false);
  expect('forumIds' in log.creates[2]).toBe(false);
  expect(log.creates[2].forumId).toBe(12);
  expect(log.creates[2].pageContext.forumId).toBe(12);
  await expect(page.locator('#omnibar-ask-scope [data-ask-scope-label]')).toHaveText('Gamma');
});
