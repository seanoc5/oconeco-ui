// The full Ask page shows the shared working indicator, like the side panel (oconeco-ui#203, #204).
// EventSource is a fake the test pushes events into, so every step is deterministic (no timers, no network).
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

async function openPage(page, testInfo, { running = true, messageStatus = 202 } = {}) {
  await page.addInitScript(() => {
    window.__sources = [];
    window.EventSource = class {
      constructor(url) { this.url = url; this.readyState = 1; this.l = {}; window.__sources.push(this); }
      addEventListener(type, fn) { (this.l[type] = this.l[type] || []).push(fn); }
      close() { this.readyState = 2; this.closed = true; }
      emit(type, data) { (this.l[type] || []).forEach((fn) => fn({ data: JSON.stringify(data) })); }
    };
  });
  await page.route('**/api/agent/sessions/*/messages', (r) => r.fulfill({ status: messageStatus, body: '' }));
  await page.goto(fixtureUrl('ask-page.html', testInfo) + '&s=s1' + (running ? '&running=1' : ''));
  await expect(page.locator('#ask')).toHaveAttribute('aria-busy', /^(true|false)$/);
}
const emit = (page, type, data) => page.evaluate(([t, d]) => window.__sources[window.__sources.length - 1].emit(t, d), [type, data]);
const line = (page) => page.locator('#ask-page-working');
const step = (page) => line(page).locator('[data-working-step]');

test('a running answer shows the working line above the conversation, with the panel\'s step wording', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await expect(line(page)).toBeVisible();
  await expect(line(page)).toHaveAttribute('data-state', 'running');
  const order = await page.evaluate(() => Array.from(document.getElementById('ask').children).map((c) => c.id || c.getAttribute('role') || c.tagName));
  expect(order.indexOf('ask-page-working')).toBeLessThan(order.indexOf('log'));
  expect(await page.locator('[data-ask-status]').count()).toBe(0); // the old plain status line is gone

  await emit(page, 'status', { message: 'connected' });
  await expect(step(page)).toHaveText('Thinking');
  await emit(page, 'status', { message: 'Searching your corpora', step: 1, maxSteps: 4 });
  await expect(step(page)).toHaveText('Searching your corpora (1 of 4)');
  await emit(page, 'tool_call', { toolName: 'search' });
  await expect(step(page)).toHaveText('Looking things up (search)');
  await emit(page, 'token', { content: 'A body ' });
  await expect(step(page)).toHaveText('Writing the answer');
  await emit(page, 'token', { content: 'of texts.' });
  await expect(page.locator('[data-ask-live]')).toHaveText('A body of texts.');
});

test('done hides the line and frees the form', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await emit(page, 'token', { content: 'Hi' });
  await emit(page, 'done', { status: 'DONE' });
  await expect(line(page)).toBeHidden();
  await expect(page.getByLabel('Follow-up question')).toBeEnabled();
});

test('a follow-up starts the line at Thinking; Stop drops the stream and says so', async ({ page }, testInfo) => {
  await openPage(page, testInfo, { running: false });
  await expect(line(page)).toBeHidden(); // a finished conversation is idle
  await page.getByLabel('Follow-up question').fill('And a forum?');
  await page.keyboard.press('Enter');
  await expect(line(page)).toHaveAttribute('data-state', 'running');
  await expect.poll(() => page.evaluate(() => window.__sources.length)).toBe(1);
  await expect(step(page)).toHaveText('Thinking');
  await line(page).locator('[data-working-stop]').click();
  await expect(line(page)).toBeHidden();
  expect(await page.evaluate(() => window.__sources[0].closed)).toBe(true);
  await expect(page.locator('[data-ask-note]')).toContainText('Stopped');
  await expect(page.getByLabel('Follow-up question')).toBeEnabled();
});

test('a failed follow-up hides the line and shows why', async ({ page }, testInfo) => {
  await openPage(page, testInfo, { running: false, messageStatus: 429 });
  await page.getByLabel('Follow-up question').fill('Again?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-note]')).toContainText('Too many questions');
  await expect(line(page)).toBeHidden();
  await expect(page.getByLabel('Follow-up question')).toBeEnabled();
});

// Issue #487: a failed request is counted once (status 0, no text); a code error after the response is not "session expired".
test('a follow-up that fails at network level sends exactly one status 0 report, without the question', async ({ page }, testInfo) => {
  const reports = [];
  await page.route('**/api/v1/client-errors', (r) => { reports.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 204, body: '' }); });
  await openPage(page, testInfo, { running: false });
  await page.unroute('**/api/agent/sessions/*/messages');
  await page.route('**/api/agent/sessions/*/messages', (r) => r.abort('failed'));
  await page.getByLabel('Follow-up question').fill('secret question');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-log]')).toContainText('session expired');
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0].status).toBe(0);
  expect(JSON.stringify(reports[0])).not.toContain('secret');
});

test('a TypeError while handling the answer does not claim the session expired', async ({ page }, testInfo) => {
  const reports = [];
  await page.route('**/api/v1/client-errors', (r) => { reports.push(1); return r.fulfill({ status: 204, body: '' }); });
  await openPage(page, testInfo, { running: false });
  await page.evaluate(() => { window.EventSource = class { constructor() { throw new TypeError('boom in rendering'); } }; });
  await page.getByLabel('Follow-up question').fill('a question');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-log]')).toContainText('boom in rendering');
  await expect(page.locator('[data-ask-log]')).not.toContainText('session expired');
  expect(reports).toEqual([]);
});
