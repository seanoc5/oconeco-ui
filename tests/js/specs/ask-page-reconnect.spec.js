// A dropped Ask stream is reopened by the page itself, so the server replays the whole answer and nothing is lost
// or doubled (issue #376). The fake server models corpusminder: a fresh EventSource (no Last-Event-ID) gets the full
// replay; an automatic browser reconnect would get only the events after the id -- which the page must never rely on.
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

async function openPage(page, testInfo) {
  await page.clock.install({ time: 1_000_000 });
  await page.addInitScript(() => {
    window.__sources = [];
    window.__server = []; // every event the run has produced so far: [type, data]
    window.EventSource = class {
      constructor(url) {
        this.url = url; this.readyState = 1; this.l = {}; window.__sources.push(this);
        // a new connection: open, then the full replay of what the run has produced so far
        setTimeout(() => { if (!this.closed) { this.seen = window.__server.length; this.emit('open'); window.__server.forEach(([t, d]) => this.emit(t, d)); } }, 0);
      }
      addEventListener(type, fn) { (this.l[type] = this.l[type] || []).push(fn); }
      close() { this.readyState = 2; this.closed = true; }
      emit(type, data) {
        const evt = data === undefined ? {} : { data: JSON.stringify(data) };
        (this.l[type] || []).forEach((fn) => fn(evt));
        // like a real EventSource, a named `error` frame also reaches the onerror handler
        if (type === 'error' && data !== undefined && this.onerror) { this.onerror(evt); }
      }
    };
    // the run produces an event: stored for replay, and sent live on the newest connection
    window.__produce = (type, data) => {
      window.__server.push([type, data]);
      const es = window.__sources[window.__sources.length - 1];
      if (es && !es.closed) { es.seen = window.__server.length; es.emit(type, data); }
    };
    // A dropped connection. If the page leaves the source open, the browser reconnects it by itself with
    // Last-Event-ID and the server resumes: only the events after the last one delivered come back.
    window.__drop = () => {
      const es = window.__sources[window.__sources.length - 1];
      es.readyState = 0; es.onerror();
      if (!es.closed) {
        const rest = window.__server.slice(es.seen || 0);
        es.seen = window.__server.length;
        es.emit('open');
        rest.forEach(([t, d]) => es.emit(t, d));
      }
    };
  });
  await page.goto(fixtureUrl('ask-page.html', testInfo) + '&s=s1&running=1');
  await expect(page.locator('#ask')).toHaveAttribute('data-ask-bound', '');
  await page.clock.pauseAt(1_000_000 + 60_000); // time now moves only with runFor
  await page.clock.runFor(10); // the first connection's open + (empty) replay
}

const produce = (page, type, data) => page.evaluate(([t, d]) => window.__produce(t, d), [type, data]);
const drop = (page) => page.evaluate(() => window.__drop());
const answer = (page) => page.locator('[data-ask-answer]').last();
const rows = (page) => page.locator('[data-ask-steps-list] > li');
const sources = (page) => page.evaluate(() => window.__sources.length);

test('tokens, drop, reconnect, more tokens: the whole answer shows once', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'The first ' });
  await produce(page, 'token', { content: 'half, ' });
  await drop(page);
  expect(await page.evaluate(() => window.__sources[0].closed)).toBe(true); // the browser's own retry is not left running
  await produce(page, 'token', { content: 'made while down, ' }); // the server keeps going during the gap
  await page.clock.runFor(1_010); // the delay, then the new connection's replay
  expect(await sources(page)).toBe(2);
  await produce(page, 'token', { content: 'and the rest.' });
  await expect(answer(page)).toHaveText('The first half, made while down, and the rest.');
  await produce(page, 'done', { status: 'DONE' });
  await expect(answer(page)).toHaveText('The first half, made while down, and the rest.');
  await expect(page.locator('[data-ask-note]')).toHaveCount(0);
});

test('step log rows and counts are the same after a reconnect, not doubled or missing', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'status', { message: 'Step 1: calling the model...', step: 1, maxSteps: 4, phase: 'model' });
  await produce(page, 'tool_call', { toolName: 'searchCorpus', args: JSON.stringify({ query: 'rivers' }), step: 1, maxSteps: 4 });
  await produce(page, 'tool_result', { toolName: 'searchCorpus', hitCount: 3, step: 1, maxSteps: 4 });
  await expect(rows(page)).toHaveCount(2);
  await drop(page);
  await produce(page, 'status', { message: 'Step 2: calling the model...', step: 2, maxSteps: 4, phase: 'model' });
  await page.clock.runFor(1_010); // the delay, then the new connection's replay
  await expect(rows(page)).toHaveText([
    'Step 1 of 4 · calling the model...',
    "Step 1 of 4 · searchCorpus 'rivers' → 3 hits",
    'Step 2 of 4 · calling the model...',
  ]);
  await expect(page.locator('[data-ask-steps-summary]')).toContainText('1 tool call');
  await expect(page.locator('[data-ask-steps-summary]')).not.toContainText('2 tool calls');
});

test('a run that finished while the page was down shows its full answer once, with no "No answer" note', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'Part one. ' });
  await drop(page);
  await produce(page, 'token', { content: 'Part two.' }); // no live connection: only stored for replay
  await produce(page, 'done', { status: 'DONE' });
  await page.clock.runFor(1_010); // the delay, then the new connection's replay
  await expect(answer(page)).toHaveText('Part one. Part two.');
  await expect(page.locator('[data-ask-note]')).toHaveCount(0);
  await expect(page.locator('#ask')).toHaveAttribute('aria-busy', 'false');
});

test('retries back off, stop at the limit, then the friendly message shows', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'Some text.' });
  await page.evaluate(() => { window.__server.length = 0; }); // the server is unreachable from here on: no replay
  const waits = [1_000, 2_000, 4_000, 8_000, 8_000];
  for (let i = 0; i < waits.length; i++) {
    await drop(page);
    await page.clock.runFor(waits[i] - 1);
    expect(await sources(page)).toBe(i + 1); // not before the delay
    await page.clock.runFor(1);
    expect(await sources(page)).toBe(i + 2);
  }
  await drop(page); // the sixth drop in a row, no frame between
  await expect(page.locator('[data-ask-note]')).toContainText('Connection interrupted');
  await page.clock.runFor(60_000);
  expect(await sources(page)).toBe(6); // no more tries
});

test('Stop during the wait cancels the retry', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'Some text.' });
  await drop(page);
  await page.getByRole('button', { name: 'Stop' }).click();
  await page.clock.runFor(30_000);
  expect(await sources(page)).toBe(1);
});

test('swapping the page out during the wait leaves no timer or stream', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'Some text.' });
  await drop(page);
  await page.evaluate(() => {
    const ask = document.getElementById('ask');
    ask.dispatchEvent(new CustomEvent('htmx:beforeCleanupElement', { bubbles: true }));
    ask.remove();
  });
  await page.clock.runFor(30_000);
  expect(await sources(page)).toBe(1);
});

test('a server error frame is not a dropped connection: no reconnect, one note, done still ends the run', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'error', { message: 'model unavailable' });
  await produce(page, 'done', { status: 'ERROR' });
  await page.clock.runFor(30_000);
  expect(await sources(page)).toBe(1);
  await expect(page.locator('[data-ask-note]')).toHaveText(['The answer failed: model unavailable']);
  await expect(page.locator('#ask')).toHaveAttribute('aria-busy', 'false');
});
