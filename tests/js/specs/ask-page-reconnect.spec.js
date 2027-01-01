// A dropped Ask stream is reopened by the page itself and resumed without losing or doubling anything (issue #376).
// The fake server models corpusminder AgentApiController / AgentEventPublisher:
//   - every connection starts with a `status` frame "connected" that has no id;
//   - live events of a running session carry id = a per-session sequence number (event.lastEventId), rising by 1;
//   - a new EventSource (no Last-Event-ID) of a RUNNING session gets only the newest 200 events (REPLAY_BUFFER), with ids;
//   - a FINISHED session is replayed in full from the database and none of those frames has an id.
// A dropped connection dispatches a bare `error` event (no data) to every `error` listener in registration order, then to
// onerror -- the page's own `error` listener was registered first, which is what hid the retry limit before.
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
    window.__server = []; // every event the run has produced: {t, d, id}
    window.__finished = false;
    window.__seq = 0;
    window.__BUFFER = 200;
    window.EventSource = class {
      constructor(url) {
        this.url = url; this.readyState = 1; this.l = {}; window.__sources.push(this);
        setTimeout(() => {
          if (this.closed) { return; }
          this.emit('open');
          this.emit('status', { message: 'connected' }); // no id, on every connection
          if (window.__finished) {
            window.__server.forEach(({ t, d }) => this.emit(t, d)); // full replay from the database, no ids
          } else {
            window.__server.slice(-window.__BUFFER).forEach(({ t, d, id }) => this.emit(t, d, id));
          }
        }, 0);
      }
      addEventListener(type, fn) { (this.l[type] = this.l[type] || []).push(fn); }
      close() { this.readyState = 2; this.closed = true; }
      emit(type, data, id) {
        // like a browser, an id-less frame (id null) reports the previous frame's id on the same connection
        if (id === null) { id = this.lastId === undefined ? '' : this.lastId; } else if (id !== undefined) { this.lastId = id; }
        const evt = data === undefined ? { type } : { type, data: JSON.stringify(data), lastEventId: id === undefined ? '' : String(id) };
        (this.l[type] || []).forEach((fn) => fn(evt));
        // like a real EventSource, a named `error` frame also reaches the onerror handler
        if (type === 'error' && data !== undefined && this.onerror) { this.onerror(evt); }
      }
    };
    // the run produces an event: stored (and buffered) with the next id, and sent live on a connection that is up
    window.__produce = (type, data, noId) => {
      const id = ++window.__seq;
      window.__server.push({ t: type, d: data, id });
      if (type === 'done') { window.__finished = true; }
      const es = window.__sources[window.__sources.length - 1];
      if (es && !es.closed && !es.dead) { es.emit(type, data, noId ? null : id); }
    };
    window.__drop = () => {
      const es = window.__sources[window.__sources.length - 1];
      es.readyState = 0; es.dead = true;
      const bare = { type: 'error' }; // no data
      (es.l.error || []).forEach((fn) => fn(bare));
      if (es.onerror) { es.onerror(bare); }
    };
  });
  await page.goto(fixtureUrl('ask-page.html', testInfo) + '&s=s1&running=1');
  await expect(page.locator('#ask')).toHaveAttribute('aria-busy', /^(true|false)$/);
  await page.clock.pauseAt(1_000_000 + 60_000); // time now moves only with runFor
  await page.clock.runFor(10); // the first connection's open + connected frame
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
  await page.evaluate(() => { window.__server.length = 0; }); // the server is unreachable from here on: only the connected frame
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

// --- lossless resume (issue #376): the page keeps its text and skips what it already rendered ---

const tok = (i) => `t${i} `;
const joined = (from, to) => Array.from({ length: to - from }, (_, k) => tok(from + k)).join('');
async function tokens(page, from, to) {
  await page.evaluate(([a, b]) => { for (let i = a; i < b; i++) { window.__produce('token', { content: `t${i} ` }); } }, [from, to]);
}

test('(a) drop after 300 tokens: the whole text is kept and nothing is doubled', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await tokens(page, 0, 300);
  await drop(page);
  await tokens(page, 300, 305); // made while down: the buffer now holds ids 106..305
  await page.clock.runFor(1_010);
  expect(await sources(page)).toBe(2);
  await expect(answer(page)).toHaveText(joined(0, 305).trim());
  await produce(page, 'token', { content: 'end' });
  await produce(page, 'done', { status: 'DONE' });
  await expect(answer(page)).toHaveText((joined(0, 305) + 'end').trim());
  await expect(page.locator('[data-ask-note]')).toHaveCount(0);
});

test('(b) the session finished during the drop: the id-less full replay shows the text once', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'status', { message: 'Step 1: calling the model...', step: 1, maxSteps: 4, phase: 'model' });
  await tokens(page, 0, 300);
  await drop(page);
  await tokens(page, 300, 305);
  await produce(page, 'done', { status: 'DONE' });
  await page.clock.runFor(1_010);
  await expect(answer(page)).toHaveText(joined(0, 305).trim());
  await expect(rows(page)).toHaveCount(1);
  await expect(page.locator('[data-ask-note]')).toHaveCount(0);
  await expect(page.locator('#ask')).toHaveAttribute('aria-busy', 'false');
});

test('(c) more than 200 events missed: the kept text stays and a note says part may be missing', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await tokens(page, 0, 10);
  await drop(page);
  await tokens(page, 10, 260); // the buffer holds ids 61..260 only; ids 11..60 are gone
  await page.clock.runFor(1_010);
  await expect(answer(page)).toHaveText((joined(0, 10) + joined(60, 260)).trim());
  await expect(page.locator('[data-ask-note]')).toHaveCount(1);
  await expect(page.locator('[data-ask-note]')).toContainText('may be missing');
});

test('(d) the step log is not doubled when the stream resumes', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'status', { message: 'Step 1: calling the model...', step: 1, maxSteps: 4, phase: 'model' });
  await produce(page, 'tool_call', { toolName: 'searchCorpus', args: JSON.stringify({ query: 'rivers' }), step: 1, maxSteps: 4 });
  await produce(page, 'tool_result', { toolName: 'searchCorpus', hitCount: 3, step: 1, maxSteps: 4 });
  await tokens(page, 0, 300);
  await drop(page);
  await page.clock.runFor(1_010);
  await expect(answer(page)).toHaveText(joined(0, 300).trim());
  await expect(rows(page)).toHaveText([
    'Step 1 of 4 · calling the model...',
    "Step 1 of 4 · searchCorpus 'rivers' → 3 hits",
  ]);
  await expect(page.locator('[data-ask-steps-summary]')).toContainText('1 tool call');
  await expect(page.locator('[data-ask-note]')).toHaveCount(0);
});

test('a server that accepts and sends only the connected frame, then drops, still hits the retry limit', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'x ' });
  await page.evaluate(() => { window.__server.length = 0; });
  for (let i = 0; i < 5; i++) {
    await drop(page);
    await page.clock.runFor(8_000); // the new connection opens and sends `connected`
  }
  await drop(page);
  await expect(page.locator('[data-ask-note]')).toContainText('Connection interrupted');
});

// --- issue #435 ---

test('an id-less done frame after id-carrying frames still ends the run', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'Answer.' });
  await page.evaluate(() => window.__produce('done', { status: 'DONE' }, true)); // the browser reports the previous id
  await expect(page.locator('#ask')).toHaveAttribute('aria-busy', 'false');
});

test('an id-less server error frame after id-carrying frames is not skipped', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'Answer.' });
  await page.evaluate(() => window.__produce('error', { message: 'boom' }, true));
  await expect(page.locator('[data-ask-note]')).toHaveText(['The answer failed: boom']);
});

// --- issue #444 ---

test('an id-less done frame on a resumed stream still ends the run', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'Answer.' });
  await drop(page);
  await page.clock.runFor(1_010); // reconnect: the buffered token replays with its id
  await page.evaluate(() => window.__produce('done', { status: 'DONE' }, true)); // stale id, same as the token's
  await expect(page.locator('#ask')).toHaveAttribute('aria-busy', 'false');
});

test('an id-less error frame on a resumed stream is not skipped', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'token', { content: 'Answer.' });
  await drop(page);
  await page.clock.runFor(1_010);
  await page.evaluate(() => window.__produce('error', { message: 'boom' }, true));
  await expect(page.locator('[data-ask-note]')).toHaveText(['The answer failed: boom']);
});

test('a finished-run replay that repeats an error frame shows "The answer failed" once', async ({ page }, testInfo) => {
  await openPage(page, testInfo);
  await produce(page, 'error', { message: 'boom' });
  await expect(page.locator('[data-ask-note]')).toHaveCount(1);
  await drop(page);
  await produce(page, 'done', { status: 'ERROR' });
  await page.clock.runFor(1_010);
  await expect(page.locator('[data-ask-note]')).toHaveText(['The answer failed: boom']);
  await expect(page.locator('#ask')).toHaveAttribute('aria-busy', 'false');
});
