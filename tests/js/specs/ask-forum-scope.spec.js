// Forum-scoped Ask: top-level forumId on forum pages, Ask panel scope display, and explicit 403 -> All forums offer (issue #350).
const path = require('path');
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

const ASK_PAGE_FILE = path.join(__dirname, '..', 'fixtures', 'ask-page.html');
const TEMPLATE = ASK_PAGE_FILE + '?running=1&s={sessionId}';
const sse = (events) => events.map(([name, data]) => 'event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n').join('');

async function open(page, testInfo, opts = {}) {
  const log = { creates: [] };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p === '/api/nav/palette') {
      return route.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } });
    }
    if (p === '/api/agent/sessions' && req.method() === 'POST') {
      const body = JSON.parse(req.postData());
      log.creates.push(body);
      if (typeof opts.onCreate === 'function') {
        const res = opts.onCreate(body, log.creates.length);
        return route.fulfill(res);
      }
      return route.fulfill({ json: Object.assign({ sessionId: 's' + log.creates.length }, opts.createExtra || {}) });
    }
    if (/\/api\/agent\/sessions\/[^/]+\/events$/.test(p)) {
      return route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
        body: sse([['token', { content: 'Expert answer.' }], ['done', { status: 'DONE' }]]),
      });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  let q = '&features=' + encodeURIComponent(opts.features || 'search ask jump');
  if (opts.forumId) { q += '&forumId=' + encodeURIComponent(opts.forumId); }
  if (opts.forumName) { q += '&forumName=' + encodeURIComponent(opts.forumName); }
  if (opts.askpage) { q += '&askpage=' + encodeURIComponent(opts.askpage); }
  if (opts.openin) { q += '&openin=' + encodeURIComponent(opts.openin); }
  await page.goto(fixtureUrl('omnibar.html', testInfo) + q);
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  return log;
}

async function askViaCtrlJ(page, question) {
  await page.keyboard.press('Control+J');
  const input = page.locator('#command-palette-input');
  await input.fill(question);
  await expect(page.locator('#command-palette-results [role="option"]')).toContainText('Ask: ' + question);
  await input.press('Enter');
}

test('Ctrl-J on a forum page sends top-level forumId, keeps pageContext.path, and shows the forum scope in the Ask panel', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, { forumId: '12' });
  await askViaCtrlJ(page, 'What are the bylaws?');

  await expect.poll(() => log.creates.length).toBe(1);
  expect(log.creates[0].task).toBe('What are the bylaws?');
  expect(log.creates[0].forumId).toBe(12);
  expect(log.creates[0].pageContext.path).toContain('omnibar.html');
  expect('allForums' in log.creates[0]).toBe(false);
  expect('forumIds' in log.creates[0]).toBe(false);

  const scope = page.locator('#omnibar-ask-scope');
  await expect(scope).not.toHaveClass(/\bhidden\b/);
  await expect(scope).toContainText('Scope:');
  await expect(scope.locator('[data-ask-scope-label]')).toHaveText('Forum #12');
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('Expert answer.');
});

test('forum name from body data-forum-name or create response is shown in the Ask panel scope bar', async ({ page }, testInfo) => {
  await open(page, testInfo, { forumId: '12', forumName: 'Zoning' });
  await askViaCtrlJ(page, 'Who chairs the board?');
  await expect(page.locator('#omnibar-ask-scope [data-ask-scope-label]')).toHaveText('Zoning');

  await page.unroute('**/api/**');
  await open(page, testInfo, { forumId: '19', createExtra: { forumName: 'Planning' } });
  await askViaCtrlJ(page, 'When is the next meeting?');
  await expect(page.locator('#omnibar-ask-scope [data-ask-scope-label]')).toHaveText('Planning');
});

test('page with no forum sends unchanged body without forumId and keeps the scope bar hidden', async ({ page }, testInfo) => {
  const log = await open(page, testInfo);
  await askViaCtrlJ(page, 'What is new?');

  await expect.poll(() => log.creates.length).toBe(1);
  expect('forumId' in log.creates[0]).toBe(false);
  expect('allForums' in log.creates[0]).toBe(false);
  expect('forumIds' in log.creates[0]).toBe(false);
  expect(log.creates[0].pageContext.path).toContain('omnibar.html');
  await expect(page.locator('#omnibar-ask-scope')).toHaveClass(/\bhidden\b/);
});

test('403 for this forum says so and offers All forums without switching silently; clicking retries with allForums', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, {
    forumId: '12',
    forumName: 'Zoning',
    onCreate: (body) => {
      if (body.forumId === 12) {
        return { status: 403, json: { error: 'Forbidden' } };
      }
      return { json: { sessionId: 's-all' } };
    },
  });

  await askViaCtrlJ(page, 'What is the zoning rule?');
  await expect.poll(() => log.creates.length).toBe(1);
  await expect(page.locator('#omnibar-ask-panel')).toBeVisible();
  await expect(page.locator('#omnibar-ask-scope [data-ask-scope-label]')).toHaveText('Zoning');

  const forbidden = page.locator('[data-ask-forum-forbidden]');
  await expect(forbidden).toBeVisible();
  await expect(forbidden.locator('.text-bad')).toContainText('You can’t ask in Zoning. You may need access to it, or a full account.');
  const retryBtn = forbidden.locator('[data-ask-retry-all-forums]');
  await expect(retryBtn).toHaveText('Ask all forums');

  // Did not switch silently: still only 1 request.
  await page.waitForTimeout(200);
  expect(log.creates).toHaveLength(1);

  // Typing a fresh question without clicking Ask all forums keeps targeting forum 12.
  const followUp = page.locator('#omnibar-ask-panel input[type="text"]');
  await followUp.fill('Still forum 12?');
  await followUp.press('Enter');
  await expect.poll(() => log.creates.length).toBe(2);
  expect(log.creates[1].forumId).toBe(12);
  expect('allForums' in log.creates[1]).toBe(false);

  // Explicitly clicking Ask all forums switches to allForums: true, omits forumId, and updates the scope bar.
  await page.locator('[data-ask-retry-all-forums]').click();
  await expect.poll(() => log.creates.length).toBe(3);
  expect(log.creates[2].task).toBe('Still forum 12?');
  expect(log.creates[2].allForums).toBe(true);
  expect(log.creates[2].forumIds).toEqual([]);
  expect('forumId' in log.creates[2]).toBe(false);
  expect('forumId' in (log.creates[2].pageContext || {})).toBe(false);
  await expect(page.locator('#omnibar-ask-scope [data-ask-scope-label]')).toHaveText('All forums');
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('Expert answer.');
});

test('403 in full-page Ask mode falls back to the panel with scope and Ask all forums offer, then opens the page on retry', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, {
    forumId: '12',
    forumName: 'Zoning',
    askpage: TEMPLATE,
    onCreate: (body) => {
      if (body.forumId === 12) {
        return { status: 403, json: {} };
      }
      return { json: { sessionId: 's-all' } };
    },
  });

  await askViaCtrlJ(page, 'What is the zoning rule?');
  await expect.poll(() => log.creates.length).toBe(1);
  expect(log.creates[0].forumId).toBe(12);

  await expect(page.locator('#omnibar-ask-panel')).toBeVisible();
  await expect(page.locator('#omnibar-ask-scope [data-ask-scope-label]')).toHaveText('Zoning');
  const retryBtn = page.locator('[data-ask-retry-all-forums]');
  await expect(retryBtn).toBeVisible();
  await expect(page.locator('[data-ask-forum-forbidden] .text-bad')).toContainText('You may need access to it, or a full account.');
  expect(log.creates).toHaveLength(1); // no silent switch

  await retryBtn.click();
  await expect(page).toHaveURL(/ask-page\.html\?running=1&s=s-all/);
  expect(log.creates).toHaveLength(2);
  expect(log.creates[1].allForums).toBe(true);
  expect(log.creates[1].forumIds).toEqual([]);
  expect('forumId' in log.creates[1]).toBe(false);
  expect('forumId' in (log.creates[1].pageContext || {})).toBe(false);
});

test('limited account: forum 403 shows the combined message, then Ask all forums 403 shows the full-account message without another offer', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, {
    forumId: '12',
    forumName: 'Zoning',
    onCreate: () => ({ status: 403, json: {} }),
  });

  await askViaCtrlJ(page, 'What is the zoning rule?');
  await expect.poll(() => log.creates.length).toBe(1);
  await expect(page.locator('[data-ask-forum-forbidden] .text-bad')).toContainText('You may need access to it, or a full account.');

  await page.locator('[data-ask-retry-all-forums]').click();
  await expect.poll(() => log.creates.length).toBe(2);
  expect(log.creates[1].allForums).toBe(true);
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('Sign in with a full account to ask questions.');
  await expect(page.locator('[data-ask-retry-all-forums]')).toHaveCount(0);
});

test('403 without a forumId keeps the generic full-account message and does not offer Ask all forums', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, {
    onCreate: () => ({ status: 403, json: {} }),
  });

  await askViaCtrlJ(page, 'What is new?');
  await expect.poll(() => log.creates.length).toBe(1);
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('Sign in with a full account to ask questions.');
  await expect(page.locator('[data-ask-retry-all-forums]')).toHaveCount(0);
});

test('switching to General LLM (no docs) sends noTools=true, omits forumId, and shows Mode badge', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, { forumId: '12', forumName: 'Zoning' });
  await page.keyboard.press('Control+J');
  const input = page.locator('#command-palette-input');
  await input.fill('What is a spline?');
  await expect(page.locator('#command-palette-results [role="option"]')).toContainText('Ask: What is a spline?');
  await page.locator('[data-ask-mode-switch="general"]').click();
  await expect(page.locator('#command-palette-results [role="option"]')).toContainText('General LLM (no docs) — Ask: What is a spline?');
  await input.press('Enter');

  await expect.poll(() => log.creates.length).toBe(1);
  expect(log.creates[0].noTools).toBe(true);
  expect('forumId' in log.creates[0]).toBe(false);
  expect('forumId' in (log.creates[0].pageContext || {})).toBe(false);
  await expect(page.locator('#omnibar-ask-scope')).toContainText('Mode:');
  await expect(page.locator('#omnibar-ask-scope [data-ask-scope-label]')).toHaveText('General LLM · no documents');
});

test('aborted Ask POST shows a plain reload hint instead of raw browser NetworkError text', async ({ page }, testInfo) => {
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p === '/api/nav/palette') {
      return route.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } });
    }
    if (p === '/api/agent/sessions' && req.method() === 'POST') {
      return route.abort('failed');
    }
    return route.fulfill({ status: 204, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=' + encodeURIComponent('search ask jump'));
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  await askViaCtrlJ(page, 'Will this fail?');
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('Connection interrupted or your session expired — reload the page and try again.');
});
