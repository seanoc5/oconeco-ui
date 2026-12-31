// Full Ask page live step log (oconeco-ui#322): step n of N, tool queries and hit counts,
// model-wait heartbeat preventing stall, fold on first token, error rows, plain-text safety.
// EventSource is replaced with a fake and clock is faked where time matters (no wall-clock sleeps).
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

async function openPage(page, testInfo, { running = true, fakeClock = false } = {}) {
  if (fakeClock) {
    await page.clock.install({ time: 1_000_000 });
  }
  await page.addInitScript(() => {
    window.__sources = [];
    window.EventSource = class {
      constructor(url) { this.url = url; this.readyState = 1; this.l = {}; window.__sources.push(this); }
      addEventListener(type, fn) { (this.l[type] = this.l[type] || []).push(fn); }
      close() { this.readyState = 2; this.closed = true; }
      emit(type, data) {
        const evt = data === undefined ? {} : { data: JSON.stringify(data) };
        (this.l[type] || []).forEach((fn) => fn(evt));
      }
    };
  });
  await page.route('**/api/agent/sessions/*/messages', (r) => r.fulfill({ status: 202, body: '' }));
  await page.goto(fixtureUrl('ask-page.html', testInfo) + '&s=s1' + (running ? '&running=1' : ''));
  await expect(page.locator('#ask')).toHaveAttribute('aria-busy', /^(true|false)$/);
}

const emit = (page, type, data) => page.evaluate(([t, d]) => window.__sources[window.__sources.length - 1].emit(t, d), [type, data]);
const workLine = (page) => page.locator('#ask-page-working');
const workStepEl = (page) => workLine(page).locator('[data-working-step]');
const stepsBox = (page) => page.locator('[data-ask-steps]');
const stepRows = (page) => page.locator('[data-ask-steps-list] > li');

test('old-format frames only: degrades cleanly with no step numbers or hit counts, folds on first token', async ({ page }, testInfo) => {
  await openPage(page, testInfo, { fakeClock: true });

  await emit(page, 'status', { message: 'connected' });
  await expect(stepsBox(page)).toHaveCount(0); // handshake alone creates no noise row

  await emit(page, 'status', { message: 'Step 1: calling the model...' });
  await expect(stepsBox(page)).toHaveAttribute('open', '');
  await expect(stepsBox(page)).toHaveAttribute('aria-live', 'off');
  await expect(stepRows(page)).toHaveText(['Step 1: calling the model...']);

  await emit(page, 'tool_call', { toolName: 'searchCorpus', args: JSON.stringify({ query: 'demo forum lens', limit: 15 }) });
  await emit(page, 'tool_result', { toolName: 'searchCorpus', resultPreview: 'preview text from older server' });
  // No hitCount or elapsedMs sent: tool row stays clean without a result suffix
  await expect(stepRows(page)).toHaveText([
    'Step 1: calling the model...',
    "searchCorpus 'demo forum lens'",
  ]);

  // Non-query args truncate to ~60 chars
  const longArgs = JSON.stringify({ corpusId: 42, filters: ['active', 'published', 'verified', 'recent'], offset: 100 });
  await emit(page, 'tool_call', { toolName: 'listDocuments', args: longArgs });
  const thirdRow = await stepRows(page).nth(2).textContent();
  expect(thirdRow).toMatch(/^listDocuments \{.*…$/);
  expect(thirdRow.length).toBeLessThanOrEqual('listDocuments '.length + 60);

  await page.clock.runFor(12_000);
  await emit(page, 'token', { content: 'Answer starts.' });
  await expect(stepsBox(page)).not.toHaveAttribute('open', '');
  await expect(stepsBox(page).locator('[data-ask-steps-summary]')).toHaveText('1 step · 2 tool calls · 12 s');

  await emit(page, 'done', { status: 'DONE' });
  await expect(workLine(page)).toBeHidden();
  await expect(stepsBox(page)).toHaveCount(1);
  await expect(stepsBox(page)).not.toHaveAttribute('open', '');

  // Disclosure reopens the folded log in the transcript
  await stepsBox(page).locator('[data-ask-steps-summary]').click();
  await expect(stepsBox(page)).toHaveAttribute('open', '');
  await expect(stepRows(page)).toHaveCount(3);
});

test('new additive fields: renders step n of N, query, hitCount, elapsedMs, heartbeat wait time and summary', async ({ page }, testInfo) => {
  await openPage(page, testInfo, { fakeClock: true });

  await emit(page, 'status', { message: 'Step 2: running tools', step: 2, maxSteps: 8, phase: 'tools' });
  await emit(page, 'tool_call', { toolName: 'searchCorpus', args: JSON.stringify({ query: 'demo forum lens', limit: 15 }) });
  await expect(stepRows(page).nth(1)).toHaveText("Step 2 of 8 · searchCorpus 'demo forum lens'");

  await emit(page, 'tool_result', { toolName: 'searchCorpus', hitCount: 11, elapsedMs: 1200 });
  await expect(stepRows(page).nth(1)).toHaveText("Step 2 of 8 · searchCorpus 'demo forum lens' → 11 hits (1.2 s)");

  await emit(page, 'tool_call', { toolName: 'lookupDoc', args: JSON.stringify({ id: 7 }) });
  await emit(page, 'tool_result', { toolName: 'lookupDoc', hitCount: 1, elapsedMs: 340 });
  await expect(stepRows(page).nth(2)).toHaveText('Step 2 of 8 · lookupDoc {"id":7} → 1 hit (340 ms)');

  await emit(page, 'tool_call', { toolName: 'searchNotes', args: JSON.stringify({ query: 'missing' }) });
  await emit(page, 'tool_result', { toolName: 'searchNotes', hitCount: 0 });
  await expect(stepRows(page).nth(3)).toHaveText("Step 2 of 8 · searchNotes 'missing' → 0 hits");

  // Model call followed by heartbeat updates the same row in place
  await emit(page, 'status', { message: 'Step 3: calling the model...', step: 3, maxSteps: 8, phase: 'model' });
  await expect(stepRows(page).nth(4)).toHaveText('Step 3 of 8 · calling the model...');

  await emit(page, 'status', {
    message: 'Waiting on gemini-4-argon',
    step: 3,
    maxSteps: 8,
    phase: 'model',
    waitingSeconds: 130,
    provider: 'GEMINI',
    model: 'gemini-4-argon',
  });
  await expect(stepRows(page)).toHaveCount(5); // updated in place, no duplicate row
  await expect(stepRows(page).nth(4)).toHaveText('Step 3 of 8 · waiting on gemini-4-argon 2 min 10 s');

  // Advance clock to 4 min 12 s (252 s) and finish at step 8
  await page.clock.runFor(252_000);
  await emit(page, 'token', { content: 'Done.' });
  await emit(page, 'done', { status: 'DONE', stepCount: 8 });
  await expect(stepsBox(page)).not.toHaveAttribute('open', '');
  await expect(stepsBox(page).locator('[data-ask-steps-summary]')).toHaveText('8 steps · 3 tool calls · 4 min 12 s');
});

test('heartbeats update the wait row in place, prevent the 20 s stall line, and keep ticking seconds out of aria-live', async ({ page }, testInfo) => {
  await openPage(page, testInfo, { fakeClock: true });

  await emit(page, 'status', { message: 'Step 3: calling the model...', step: 3, maxSteps: 8, phase: 'model' });
  await expect(workStepEl(page)).toHaveText('Step 3: calling the model... (3 of 8)');

  // Record every mutation inside the aria-live status region
  await page.evaluate(() => {
    window.__liveMutations = [];
    const target = document.querySelector('#ask-page-working [data-working-step]');
    const obs = new MutationObserver(() => window.__liveMutations.push(target.textContent));
    obs.observe(target, { childList: true, characterData: true, subtree: true });
  });

  // Three heartbeats at 15 s intervals (45 s total > 20 s stall threshold)
  for (const secs of [15, 30, 45]) {
    await page.clock.runFor(15_000);
    await emit(page, 'status', {
      message: 'Waiting on gemini-4-argon',
      step: 3,
      maxSteps: 8,
      phase: 'model',
      waitingSeconds: secs,
      provider: 'GEMINI',
      model: 'gemini-4-argon',
    });
    await expect(workLine(page)).not.toHaveAttribute('data-stalled', /.*/);
  }

  await expect(stepRows(page)).toHaveCount(1);
  await expect(stepRows(page).first()).toHaveText('Step 3 of 8 · waiting on gemini-4-argon 45 s');
  expect(await page.evaluate(() => window.__liveMutations)).toEqual([]);
});

test('without heartbeats, the 20 s stall line appears while the open step log keeps the last step visible', async ({ page }, testInfo) => {
  await openPage(page, testInfo, { fakeClock: true });

  await emit(page, 'status', { message: 'Step 3: calling the model...', step: 3, maxSteps: 8, phase: 'model' });
  await page.clock.runFor(25_000);

  await expect(workLine(page)).toHaveAttribute('data-stalled', '');
  await expect(workLine(page).locator('.oc-working__line')).toContainText('still waiting on the model');
  await expect(stepsBox(page)).toHaveAttribute('open', '');
  await expect(stepRows(page).first()).toHaveText('Step 3 of 8 · calling the model...');
});

test('follow-up turn creates its own step log while keeping the earlier turn folded; token-only stream adds no empty log', async ({ page }, testInfo) => {
  await openPage(page, testInfo, { running: false, fakeClock: true });

  // Turn 2: token-only stream -> no step log created
  await page.getByLabel('Follow-up question').fill('Quick question');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__sources.length)).toBe(1);
  await emit(page, 'token', { content: 'Quick answer.' });
  await emit(page, 'done', { status: 'DONE' });
  await expect(stepsBox(page)).toHaveCount(0);

  // Turn 3: with steps -> folds on token and stays in transcript
  await page.getByLabel('Follow-up question').fill('Deep question');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__sources.length)).toBe(2);
  await emit(page, 'status', { message: 'Searching', step: 1, maxSteps: 4 });
  await emit(page, 'tool_call', { toolName: 'searchCorpus', args: '{"query":"deep"}' });
  await emit(page, 'tool_result', { toolName: 'searchCorpus', hitCount: 4, elapsedMs: 500 });
  await page.clock.runFor(5_000);
  await emit(page, 'token', { content: 'Deep answer.' });
  await emit(page, 'done', { status: 'DONE' });

  await expect(stepsBox(page)).toHaveCount(1);
  await expect(stepsBox(page)).not.toHaveAttribute('open', '');
  await expect(stepsBox(page).locator('[data-ask-steps-summary]')).toHaveText('1 step · 1 tool call · 5 s');

  // Turn 4: another run creates a second step log without touching Turn 3's folded log
  await page.getByLabel('Follow-up question').fill('Another question');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__sources.length)).toBe(3);
  await emit(page, 'status', { message: 'Checking notes', step: 1, maxSteps: 2 });
  await expect(stepsBox(page)).toHaveCount(2);
  await expect(stepsBox(page).nth(0)).not.toHaveAttribute('open', '');
  await expect(stepsBox(page).nth(1)).toHaveAttribute('open', '');
  await emit(page, 'token', { content: 'Second answer.' });
  await emit(page, 'done', { status: 'DONE' });
  await expect(stepsBox(page).nth(1)).not.toHaveAttribute('open', '');
});

test('error frames render in the step log as well as the existing note, and keep the log open on failure', async ({ page }, testInfo) => {
  await openPage(page, testInfo, { fakeClock: true });

  await emit(page, 'status', { message: 'Step 3: calling the model...', step: 3, maxSteps: 8, phase: 'model' });
  await page.clock.runFor(120_000);
  await emit(page, 'error', { message: 'gemini-4-argon did not answer within 120 s (step 3 of 8)' });
  await emit(page, 'done', { status: 'ERROR' });

  await expect(page.locator('[data-ask-note]')).toContainText('The answer failed: gemini-4-argon did not answer within 120 s (step 3 of 8)');
  await expect(stepsBox(page)).toHaveAttribute('open', '');
  const errRow = stepsBox(page).locator('[data-ask-step-kind="error"]');
  await expect(errRow).toHaveText('Step 3 of 8 · Error: gemini-4-argon did not answer within 120 s (step 3 of 8)');
  await expect(stepsBox(page).locator('[data-ask-steps-summary]')).toHaveText('3 steps · 2 min 00 s');
});

test('args, model, status and error text render strictly as plain text (no HTML injection)', async ({ page }, testInfo) => {
  await openPage(page, testInfo);

  const payload = '<img src=x onerror="window.__xss=1"><b>bold</b>';
  await emit(page, 'status', { message: payload, step: 1, maxSteps: 2 });
  await emit(page, 'tool_call', { toolName: 'search<script>', args: JSON.stringify({ query: payload }) });
  await emit(page, 'status', { waitingSeconds: 10, model: payload, step: 2, maxSteps: 2 });
  await emit(page, 'error', { message: payload });

  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  await expect(stepsBox(page).locator('img, b, script')).toHaveCount(0);
  await expect(stepRows(page).nth(0)).toContainText(payload);
  await expect(stepRows(page).nth(1)).toContainText("search<script> '" + payload + "'");
  await expect(stepRows(page).nth(2)).toContainText('waiting on ' + payload + ' 10 s');
  await expect(stepRows(page).nth(3)).toContainText('Error: ' + payload);
});

test('parallel tool calls match tool_result by toolName; SSE open resets the log before replay', async ({ page }, testInfo) => {
  await openPage(page, testInfo);

  await emit(page, 'status', { message: 'Step 2: running tools', step: 2, maxSteps: 6, phase: 'tools' });
  await emit(page, 'tool_call', { toolName: 'searchCorpus', args: '{"query":"first"}' });
  await emit(page, 'tool_call', { toolName: 'searchForums', args: '{"query":"second"}' });
  // Out-of-order completion: second tool returns before first
  await emit(page, 'tool_result', { toolName: 'searchForums', hitCount: 3, elapsedMs: 600 });
  await emit(page, 'tool_result', { toolName: 'searchCorpus', hitCount: 9, elapsedMs: 1400 });
  await expect(stepRows(page)).toHaveText([
    'Step 2 of 6 · running tools',
    "Step 2 of 6 · searchCorpus 'first' → 9 hits (1.4 s)",
    "Step 2 of 6 · searchForums 'second' → 3 hits (600 ms)",
  ]);

  // Reconnect replay (`open` event) clears prior rows so replayed events do not duplicate
  await emit(page, 'open');
  await expect(stepsBox(page)).toHaveCount(0);
  await emit(page, 'status', { message: 'Step 2: running tools', step: 2, maxSteps: 6, phase: 'tools' });
  await expect(stepRows(page)).toHaveText(['Step 2 of 6 · running tools']);
});

for (const via of ['document', 'the Ask root alone']) {
  test(`htmx:beforeCleanupElement on ${via} closes the stream and stops working timers when swapped out`, async ({ page }, testInfo) => {
    await openPage(page, testInfo, { fakeClock: true });

    await emit(page, 'status', { message: 'Step 1: calling the model...', step: 1, maxSteps: 4 });
    await page.evaluate((target) => {
      const ask = document.getElementById('ask');
      if (target === 'document') {
        document.dispatchEvent(new CustomEvent('htmx:beforeCleanupElement', { detail: { elt: ask } }));
      } else {
        ask.dispatchEvent(new CustomEvent('htmx:beforeCleanupElement', { bubbles: true }));
      }
    }, via === 'document' ? 'document' : 'root');
    expect(await page.evaluate(() => window.__sources[0].closed)).toBe(true);

    // Elapsed timer should no longer advance after cleanup
    const elapsedBefore = await workLine(page).locator('[data-working-elapsed]').textContent();
    await page.clock.runFor(10_000);
    expect(await workLine(page).locator('[data-working-elapsed]').textContent()).toBe(elapsedBefore);
  });
}

test('network drop mid-answer shows the friendly message and ends the step log (no step left running)', async ({ page }, testInfo) => {
  await openPage(page, testInfo, { fakeClock: true });

  await emit(page, 'status', { message: 'Step 2: calling the model...', step: 2, maxSteps: 8, phase: 'model' });
  await emit(page, 'tool_call', { toolName: 'search', args: { query: 'rivers' }, step: 2 });
  await page.evaluate(() => {
    const es = window.__sources[window.__sources.length - 1];
    es.readyState = 2; // a dropped connection the browser gave up reconnecting
    es.onerror();
  });
  // The page retries on its own (5 tries, backoff) before it gives up; every retry drops again here.
  for (let i = 0; i < 5; i++) {
    await page.clock.runFor(8_000);
    await page.evaluate(() => { const es = window.__sources[window.__sources.length - 1]; es.readyState = 2; es.onerror(); });
  }

  await expect(page.locator('[data-ask-note]')).toContainText('Connection interrupted or your session expired — reload the page and try again.');
  const summary = stepsBox(page).locator('[data-ask-steps-summary]');
  await expect(summary).not.toBeEmpty();
  await expect(page.locator('#ask-page-working')).toBeHidden();
  const before = await summary.textContent();
  await page.clock.runFor(30_000);
  await expect(summary).toHaveText(before); // finalized: the elapsed time no longer ticks
});
