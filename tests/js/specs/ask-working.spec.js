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

// The Ask panel (command-palette.js) drives oconeco/working: steps from the SSE events, Stop, Esc, stall.
// EventSource is replaced by a fake the test pushes events into; the clock is fake so 20 s costs nothing.
async function openAsk(page, testInfo) {
  await page.clock.install({ time: 0 });
  await page.addInitScript(() => {
    window.__sources = [];
    window.EventSource = class {
      constructor(url) { this.url = url; this.readyState = 1; this.l = {}; window.__sources.push(this); }
      addEventListener(type, fn) { (this.l[type] = this.l[type] || []).push(fn); }
      close() { this.readyState = 2; this.closed = true; }
      emit(type, data) { (this.l[type] || []).forEach((fn) => fn({ data: JSON.stringify(data) })); }
    };
  });
  await page.route('**/api/nav/palette', (r) => r.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } }));
  await page.route('**/api/agent/sessions', (r) => r.fulfill({ json: { sessionId: 's1' } }));
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=search%20ask%20jump');
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  await page.keyboard.press('Control+K');
  await page.keyboard.type('?what is the farm bill');
  await page.keyboard.press('Enter');
  await expect(page.locator('#omnibar-ask-panel')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__sources.length)).toBe(1);
  // From here time moves only with runFor, so a slow machine cannot skew the seconds. (Paused earlier, the omnibar's own timers would not run.)
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 3000));
}
const emit = (page, type, data) => page.evaluate(([t, d]) => window.__sources[0].emit(t, d), [type, data]);

test('the working line sits above the answer, shows the step and counts seconds; the old faint status line is gone', async ({ page }, testInfo) => {
  await openAsk(page, testInfo);
  const line = page.locator('#ask-working');
  await expect(line).toBeVisible();
  await expect(line).toHaveAttribute('data-state', 'running');
  // above the log, not below it
  const order = await page.evaluate(() => {
    const kids = Array.from(document.getElementById('omnibar-ask-panel').children).map((c) => c.id || c.getAttribute('role') || c.tagName);
    return kids;
  });
  expect(order.indexOf('ask-working')).toBeLessThan(order.indexOf('log'));
  expect(order.filter((k) => k === 'DIV' || k === 'ask-working').length).toBeGreaterThan(0);

  await emit(page, 'status', { message: 'connected' });
  await expect(line.locator('[data-working-step]')).toHaveText('Thinking');
  await emit(page, 'status', { message: 'Searching your corpora', step: 1, maxSteps: 4 });
  await expect(line.locator('[data-working-step]')).toHaveText('Searching your corpora (1 of 4)');
  await emit(page, 'tool_call', { toolName: 'search' });
  await expect(line.locator('[data-working-step]')).toHaveText('Looking things up (search)');
  const secs = async () => parseInt(await line.locator('[data-working-elapsed]').textContent(), 10);
  const before = await secs();
  await page.clock.runFor(12000);
  const gained = (await secs()) - before; // the display updates on a 1 s tick, so allow a second either way
  expect(gained).toBeGreaterThanOrEqual(11);
  expect(gained).toBeLessThanOrEqual(13);
  await emit(page, 'token', { content: 'The farm bill' });
  await expect(line.locator('[data-working-step]')).toHaveText('Writing the answer');
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('The farm bill');
  await emit(page, 'done', { status: 'COMPLETED' });
  await expect(line).toBeHidden();
});

test('twenty quiet seconds turn the line into the stall message; the next event clears it', async ({ page }, testInfo) => {
  await openAsk(page, testInfo);
  await emit(page, 'status', { message: 'Searching your corpora' });
  await page.clock.runFor(34000);
  await expect(page.locator('#ask-working .oc-working__line')).toHaveText(/^Searching your corpora · still waiting on the model, (33|34|35) s$/);
  await expect(page.locator('#ask-working')).toHaveAttribute('data-stalled', '');
  await emit(page, 'token', { content: 'x' });
  await expect(page.locator('#ask-working')).not.toHaveAttribute('data-stalled', /.*/);
});

test('Stop closes the stream, frees the panel and says so', async ({ page }, testInfo) => {
  await openAsk(page, testInfo);
  await emit(page, 'status', { message: 'Searching your corpora' });
  await page.click('#ask-working [data-working-stop]');
  expect(await page.evaluate(() => window.__sources[0].closed)).toBe(true);
  await expect(page.locator('#ask-working')).toBeHidden();
  await expect(page.locator('#omnibar-ask-panel [role="log"]')).toContainText('Stopped');
  await expect(page.locator('#omnibar-ask-panel input[type="text"]')).toBeEnabled();
});

test('Esc stops a running answer first, and closes the panel only when nothing is running', async ({ page }, testInfo) => {
  await openAsk(page, testInfo);
  await emit(page, 'status', { message: 'Searching your corpora' });
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__sources[0].closed)).toBe(true);
  await expect(page.locator('#omnibar-ask-panel')).not.toHaveClass(/\bhidden\b/);
  await expect(page.locator('#ask-working')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#omnibar-ask-panel')).toHaveClass(/\bhidden\b/); // the fixture has no Tailwind, so test the class
});

test('Stop pressed while the question is still being sent opens no stream when the reply arrives late', async ({ page }, testInfo) => {
  await page.clock.install({ time: 0 });
  await page.addInitScript(() => {
    window.__sources = [];
    window.EventSource = class {
      constructor(url) { this.url = url; this.readyState = 1; this.l = {}; window.__sources.push(this); }
      addEventListener(type, fn) { (this.l[type] = this.l[type] || []).push(fn); }
      close() { this.readyState = 2; }
    };
  });
  let release;
  const gate = new Promise((r) => { release = r; });
  await page.route('**/api/nav/palette', (r) => r.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } }));
  await page.route('**/api/agent/sessions', async (r) => { await gate; await r.fulfill({ json: { sessionId: 's1' } }); });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=search%20ask%20jump');
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  await page.keyboard.press('Control+K');
  await page.keyboard.type('?what is the farm bill');
  await page.keyboard.press('Enter');
  await expect(page.locator('#ask-working')).toHaveAttribute('data-state', 'running');
  await page.click('#ask-working [data-working-stop]'); // pressed during "Starting", before any session exists
  await expect(page.locator('#ask-working')).toBeHidden();
  await expect(page.locator('#omnibar-ask-panel input[type="text"]')).toBeEnabled();
  release();
  await page.waitForTimeout(300); // let the POST reply land
  expect(await page.evaluate(() => window.__sources.length)).toBe(0);
  await expect(page.locator('#ask-working')).toBeHidden();
  await expect(page.locator('#omnibar-ask-panel input[type="text"]')).toBeEnabled();
});

test('Stop during the first POST, then the POST fails: the next question starts fresh instead of "Still starting" forever', async ({ page }, testInfo) => {
  await page.clock.install({ time: 0 });
  await page.addInitScript(() => {
    window.__sources = [];
    window.EventSource = class {
      constructor(url) { this.url = url; this.readyState = 1; this.l = {}; window.__sources.push(this); }
      addEventListener(type, fn) { (this.l[type] = this.l[type] || []).push(fn); }
      close() { this.readyState = 2; }
    };
  });
  let release;
  const gate = new Promise((r) => { release = r; });
  let posts = 0;
  await page.route('**/api/nav/palette', (r) => r.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } }));
  await page.route('**/api/agent/sessions', async (r) => {
    posts += 1;
    if (posts === 1) { await gate; await r.fulfill({ status: 500, json: {} }); return; }
    await r.fulfill({ json: { sessionId: 's2' } });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=search%20ask%20jump');
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  await page.keyboard.press('Control+K');
  await page.keyboard.type('?what is the farm bill');
  await page.keyboard.press('Enter');
  await expect(page.locator('#ask-working')).toHaveAttribute('data-state', 'running');
  await page.click('#ask-working [data-working-stop]');
  const log = page.locator('#omnibar-ask-panel [role="log"]');
  const input = page.locator('#omnibar-ask-panel input[type="text"]');
  await expect(input).toBeEnabled();
  release();
  await expect(log).toContainText('Ask failed (500)'); // the normal error, shown once the failed POST lands
  expect(await page.evaluate(() => window.__sources.length)).toBe(0);
  // ask again: a new request goes out and the working line works
  await input.fill('and the farm subsidies?');
  await input.press('Enter');
  await expect.poll(() => posts).toBe(2);
  await expect(log).not.toContainText('Still starting');
  await expect.poll(() => page.evaluate(() => window.__sources.length)).toBe(1);
  await expect(page.locator('#ask-working')).toHaveAttribute('data-state', 'running');
});
