// Ask opens on a full page, or in the side panel, with a hand-over between them (oconeco-ui#203).
const path = require('path');
const { pathToFileURL } = require('url');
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

const ENTRIES = [{ id: 'a', name: 'Settings', route: '/settings', summary: 'Your settings', sectionName: 'Account', keywords: 'preferences' }];
// The page route is a real file so the navigation lands somewhere: /abs/path/ask-page.html?running=1&s={sessionId}
const ASK_PAGE_FILE = path.join(__dirname, '..', 'fixtures', 'ask-page.html');
const TEMPLATE = ASK_PAGE_FILE + '?running=1&s={sessionId}';
const sse = (events) => events.map(([name, data]) => 'event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n').join('');

// Opens the omnibar fixture with the agent endpoints stubbed; records creates, follow-ups and prefs saves.
async function open(page, testInfo, opts = {}) {
  const log = { creates: [], messages: [], saves: [], bodies: [] };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p === '/api/nav/palette') {
      return route.fulfill({ json: { entries: ENTRIES }, headers: { ETag: '"v1"' } });
    }
    if (p === '/api/agent/sessions' && req.method() === 'POST') {
      log.creates.push(JSON.parse(req.postData()));
      if (opts.createGate) { await opts.createGate; }
      if (opts.failCreate) { return route.fulfill({ status: 500, body: '' }); }
      return route.fulfill({ json: { sessionId: 's1' } });
    }
    if (/\/api\/agent\/sessions\/[^/]+\/messages$/.test(p)) {
      log.messages.push(JSON.parse(req.postData()));
      return route.fulfill({ status: 202, body: '' });
    }
    if (/\/api\/agent\/sessions\/[^/]+\/events$/.test(p)) {
      if (opts.eventsGate && !new URL(page.url()).pathname.endsWith('/ask-page.html')) { await opts.eventsGate; }
      if (opts.partialStream && !new URL(page.url()).pathname.endsWith('/ask-page.html')) {
        // part of an answer and no `done`: the panel is still mid-answer
        return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body: sse([['token', { content: 'A body ' }]]) });
      }
      return route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
        body: sse([['token', { content: 'A body ' }], ['token', { content: 'of texts.' }], ['done', { status: 'DONE' }]]),
      });
    }
    if (p === '/api/prefs/panel' && req.method() === 'PUT') {
      log.saves.push(JSON.parse(req.postData()));
      return route.fulfill({ status: 204, body: '' });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  let q = '&features=' + encodeURIComponent(opts.features || 'ask') + '&prefs=' + encodeURIComponent('/api/prefs/panel');
  if (opts.template !== null) { q += '&askpage=' + encodeURIComponent(opts.template || TEMPLATE); }
  if (opts.openin) { q += '&openin=' + opts.openin; }
  if (opts.state) { q += '&state=' + encodeURIComponent(JSON.stringify(opts.state)); }
  await page.goto(fixtureUrl('omnibar.html', testInfo) + q);
  // goto resolves on `load`, but the omnibar (and its Ctrl+J binding) initializes in htmx's own
  // setTimeout(0) after DOMContentLoaded (htmx:load on body). Under CPU load a keystroke sent right
  // after goto can land before that and is lost. A timer queued now runs after htmx's, so once it
  // fires the omnibar is wired.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  return log;
}

async function askFromKeyboard(page, text) {
  await page.keyboard.press('Control+J');
  await page.keyboard.type(text);
  // Enter acts on the selected row, so wait until the Ask row for this text has rendered.
  await expect(page.locator('#command-palette-results [role="option"]')).toContainText('Ask: ' + text);
  await page.keyboard.press('Enter');
}

const onAskPage = (page) => expect(page).toHaveURL(/ask-page\.html\?running=1&s=s1/);

test('default is the full page: Ctrl+J, type, Enter lands on the page and the answer streams there', async ({ page }, testInfo) => {
  const log = await open(page, testInfo);
  await askFromKeyboard(page, 'What is a corpus?');
  await onAskPage(page);
  await expect(page.locator('[data-ask-answer]')).toHaveText('A body of texts.');
  expect(log.creates).toHaveLength(1);
  expect(log.creates[0].task).toBe('What is a corpus?');
  await expect(page.locator('#omnibar-ask-panel')).toHaveCount(0);
});

test('on the page a follow-up continues the same session', async ({ page }, testInfo) => {
  const log = await open(page, testInfo);
  await askFromKeyboard(page, 'What is a corpus?');
  await onAskPage(page);
  await expect(page.locator('[data-ask-answer]')).toHaveText('A body of texts.');
  await page.getByLabel('Follow-up question').fill('And a forum?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-question]').nth(1)).toHaveText('And a forum?');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('A body of texts.');
  expect(log.messages).toEqual([{ message: 'And a forum?' }]);
  expect(log.creates).toHaveLength(1); // never re-asked as a new session
  await expect(page.locator('[data-ask-context]')).toHaveAttribute('href', '/topics/7');
});

test('side-panel setting: the panel answers in place, no navigation, no page', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, { openin: 'panel' });
  await askFromKeyboard(page, 'What is a corpus?');
  await expect(page.locator('#omnibar-ask-panel')).toBeVisible();
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('A body of texts.');
  expect(page.url()).toContain('omnibar.html');
  expect(log.creates).toHaveLength(1);
});

test('the panel\'s Full page button moves the same session to the page without re-asking', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, { openin: 'panel' });
  await askFromKeyboard(page, 'What is a corpus?');
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('A body of texts.');
  await page.locator('#omnibar-ask-fullpage').click();
  await onAskPage(page);
  expect(log.creates).toHaveLength(1); // the page attached to s1; nothing was asked again
});

test('Full page mid-answer: the page re-attaches to the stream and shows the answer', async ({ page }, testInfo) => {
  let release;
  const eventsGate = new Promise((r) => { release = r; }); // the panel's stream is still waiting for its first token
  const log = await open(page, testInfo, { openin: 'panel', eventsGate });
  await askFromKeyboard(page, 'What is a corpus?');
  await expect(page.locator('#omnibar-ask-panel')).toBeVisible();
  await expect(page.locator('#omnibar-ask-fullpage')).toBeEnabled();
  await page.locator('#omnibar-ask-fullpage').click();
  await onAskPage(page);
  await expect(page.locator('[data-ask-answer]')).toHaveText('A body of texts.');
  expect(log.creates).toHaveLength(1);
  release();
});

test('Full page pressed before the session exists waits for the id, then goes', async ({ page }, testInfo) => {
  let release;
  const createGate = new Promise((r) => { release = r; });
  const log = await open(page, testInfo, { openin: 'panel', createGate });
  await askFromKeyboard(page, 'What is a corpus?');
  await expect(page.locator('#omnibar-ask-panel')).toBeVisible();
  await page.locator('#omnibar-ask-fullpage').click();
  await expect(page.locator('#omnibar-ask-fullpage')).toBeDisabled();
  expect(page.url()).toContain('omnibar.html');
  release();
  await onAskPage(page);
  expect(log.creates).toHaveLength(1);
});

test('closing the panel cancels a Full page still waiting for its session id', async ({ page }, testInfo) => {
  let release;
  const createGate = new Promise((r) => { release = r; });
  await open(page, testInfo, { openin: 'panel', createGate });
  await askFromKeyboard(page, 'What is a corpus?');
  await page.locator('#omnibar-ask-fullpage').click();
  await page.getByLabel('Close the Ask panel (Esc)').click();
  await expect(page.locator('#omnibar-ask-panel')).toHaveClass(/hidden/); // the fixture has no Tailwind, so check the class
  release();
  await page.waitForTimeout(300);
  expect(page.url()).toContain('omnibar.html'); // no navigation after the panel was dismissed
});

test('a failed create leaves Full page disabled, since there is no session to hand over', async ({ page }, testInfo) => {
  await open(page, testInfo, { openin: 'panel', failCreate: true });
  await askFromKeyboard(page, 'What is a corpus?');
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('Ask failed (500).');
  await expect(page.locator('#omnibar-ask-fullpage')).toBeDisabled();
});

test('an app without an Ask page keeps today\'s behaviour: the panel, and no Full page button', async ({ page }, testInfo) => {
  await open(page, testInfo, { template: null });
  await askFromKeyboard(page, 'What is a corpus?');
  await expect(page.locator('#omnibar-ask-panel')).toBeVisible();
  await expect(page.locator('#omnibar-ask-fullpage')).toHaveCount(0);
});

test('Ask opens in: a setting on the Ask tab, saved server-side, default Full page', async ({ page }, testInfo) => {
  const log = await open(page, testInfo, { features: 'ask heuresis' });
  await page.keyboard.press('Control+J');
  const select = page.locator('#heuresis-ask-in');
  await expect(select).toBeVisible();
  await expect(select).toHaveValue('page');
  await select.selectOption('panel');
  await expect.poll(() => log.saves).toContainEqual({ panelId: 'heuresis', askIn: 'panel' });
  await page.locator('#heuresis-input').fill('What is a corpus?');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.locator('#omnibar-ask-panel')).toBeVisible(); // the new choice applies at once
});

test('a saved Side panel choice is honoured on load; the setting is hidden off the Ask tab', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'ask heuresis', state: { askIn: 'panel' } });
  await page.keyboard.press('Control+K');
  await expect(page.locator('#heuresis-ask-in')).toBeHidden();
  await page.keyboard.press('Control+J');
  await expect(page.locator('#heuresis-ask-in')).toHaveValue('panel');
});

// Back from the Ask page: the browser may restore the old page from the bfcache exactly as it was left.
// Playwright runs with the bfcache off, so a restore is simulated with a synthetic persisted pageshow.
const persistedPageshow = (page) => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));

test('Back after Ask on a page: no progress cursor is left behind', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await askFromKeyboard(page, 'What is a corpus?');
  await onAskPage(page);
  await page.goBack();
  await expect(page).toHaveURL(/omnibar\.html/);
  expect(await page.evaluate(() => document.body.style.cursor)).toBe('');
});

test('the cursor is cleared before navigating, so a cancelled navigation cannot leave it stuck', async ({ page }, testInfo) => {
  let release;
  const createGate = new Promise((r) => { release = r; });
  await open(page, testInfo, { createGate });
  await askFromKeyboard(page, 'What is a corpus?');
  await expect.poll(() => page.evaluate(() => document.body.style.cursor)).toBe('progress'); // while the session is created
  release();
  await onAskPage(page);
});

test('a bfcache restore after Full page resets the panel: not busy, no working text, Full page enabled, no cursor', async ({ page }, testInfo) => {
  let release;
  const eventsGate = new Promise((r) => { release = r; });
  await open(page, testInfo, { openin: 'panel', eventsGate }); // the answer is still streaming when Full page is pressed
  // Full page is enabled the moment the question is asked, before the session exists, so "enabled" is not a ready
  // signal. The events request is: the panel opens the stream only after it has stored the session id, and the reset
  // on a restore disables Full page while that id is still null. Wait for it before simulating the restore.
  const streamOpened = page.waitForRequest((req) => /\/api\/agent\/sessions\/[^/]+\/events$/.test(new URL(req.url()).pathname));
  await askFromKeyboard(page, 'What is a corpus?');
  await streamOpened;
  await page.evaluate(() => { document.body.style.cursor = 'progress'; }); // the state a restored page could carry
  await persistedPageshow(page);
  expect(await page.evaluate(() => document.body.style.cursor)).toBe('');
  await expect(page.locator('#omnibar-ask-panel input, #omnibar-ask-panel textarea').first()).toBeEnabled();
  await expect(page.locator('#omnibar-ask-panel button[type="submit"], #omnibar-ask-panel button:has-text("Send")').first()).toBeEnabled();
  await expect(page.locator('#omnibar-ask-fullpage')).toBeEnabled();
  release();
});

test('Full page mid-answer, then a bfcache restore: the cut-off answer is marked interrupted, with a link to the page', async ({ page }, testInfo) => {
  await open(page, testInfo, { openin: 'panel', partialStream: true });
  await askFromKeyboard(page, 'What is a corpus?');
  const log = page.locator('#omnibar-ask-panel [role="log"]');
  await expect(log).toContainText('A body '); // part of the answer has streamed
  // Stay on this page: the navigation Full page starts is not followed, as with a bfcache page that was left.
  await page.evaluate(() => window.navigation.addEventListener('navigate', (e) => { if (e.cancelable) { e.preventDefault(); } }));
  await page.locator('#omnibar-ask-fullpage').click();
  await expect(page.locator('#omnibar-ask-fullpage')).toBeEnabled();
  await persistedPageshow(page);
  const note = log.locator('[data-ask-interrupted]');
  await expect(note).toContainText('Answer interrupted');
  await expect(note.locator('a')).toHaveAttribute('href', /ask-page\.html\?running=1&s=s1/);
});

test('leaving by an ordinary link mid-answer, then a bfcache restore: the cut-off answer is marked interrupted', async ({ page }, testInfo) => {
  await open(page, testInfo, { openin: 'panel', partialStream: true });
  await askFromKeyboard(page, 'What is a corpus?');
  const log = page.locator('#omnibar-ask-panel [role="log"]');
  await expect(log).toContainText('A body '); // part of the answer has streamed, and it is still streaming
  await persistedPageshow(page); // the page was hidden by some route other than Full page
  const note = log.locator('[data-ask-interrupted]');
  await expect(note).toContainText('Answer interrupted');
  await expect(note).toContainText('page was left');
});

test('a bfcache restore after a finished answer adds no interrupted note', async ({ page }, testInfo) => {
  await open(page, testInfo, { openin: 'panel' });
  await askFromKeyboard(page, 'What is a corpus?');
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('A body of texts.');
  await persistedPageshow(page);
  await expect(page.locator('[data-ask-interrupted]')).toHaveCount(0);
});

test('a non-persisted pageshow (a normal load) leaves the panel alone', async ({ page }, testInfo) => {
  let release;
  const eventsGate = new Promise((r) => { release = r; });
  await open(page, testInfo, { openin: 'panel', eventsGate });
  await askFromKeyboard(page, 'What is a corpus?');
  await expect(page.locator('#omnibar-ask-panel input, #omnibar-ask-panel textarea').first()).toBeDisabled(); // busy while streaming
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false })));
  await expect(page.locator('#omnibar-ask-panel input, #omnibar-ask-panel textarea').first()).toBeDisabled();
  release();
});
