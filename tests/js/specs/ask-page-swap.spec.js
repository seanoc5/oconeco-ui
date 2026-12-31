// A swapped-in Ask page is set up even though its script tag no longer re-initialises globals (oconeco-ui#335):
// ask-page.js has a load-once guard, so the new [data-ask-page] must be wired through htmx.onLoad.
const { test, expect } = require('@playwright/test');
const { fixtureUrl, swapIn } = require('./helpers');

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const sse = (events) => events.map(([name, data]) => 'event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n').join('');
const SCRIPT = '<script src="../../../oconeco-ui-lib/src/main/resources/static/oconeco/js/ask-page.js"></script>';
const FRESH = '<section data-ask-page data-ask-session="s2" data-ask-running="%RUNNING%" aria-label="Ask">'
  + '<div data-ask-log role="log"><div data-ask-question>Second</div><div data-ask-answer %LIVE%></div></div>'
  + '<form data-ask-form><input type="text" aria-label="Follow-up question"><button type="submit">Send</button></form></section>' + SCRIPT;

async function open(page, testInfo) {
  const log = { messages: [], events: [] };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (/\/api\/agent\/sessions\/[^/]+\/messages$/.test(p)) {
      log.messages.push({ path: p, body: JSON.parse(req.postData()) });
      return route.fulfill({ status: 202, body: '' });
    }
    if (/\/api\/agent\/sessions\/[^/]+\/events$/.test(p)) {
      log.events.push(p);
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' },
        body: sse([['token', { content: 'An answer.' }], ['done', { status: 'DONE' }]]) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('ask-swap.html', testInfo));
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0))); // after htmx's own init timer
  return log;
}

// Swaps new main content in (scripts in it are evaluated by htmx, as for a boosted navigation).
const swap = (page, html) => swapIn(page, '#main', html);

test('a swapped-in Ask page with its script tag is set up: a follow-up posts once to its own session', async ({ page }, testInfo) => {
  const log = await open(page, testInfo);
  await swap(page, FRESH.replace('%RUNNING%', 'false').replace('%LIVE%', ''));
  await expect(page.locator('[data-ask-page][data-ask-session="s2"]')).toHaveAttribute('aria-busy', /^(true|false)$/);
  await page.getByLabel('Follow-up question').fill('And then?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-question]').nth(1)).toHaveText('And then?');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('An answer.');
  expect(log.messages).toEqual([{ path: '/api/agent/sessions/s2/messages', body: { message: 'And then?' } }]); // once, not doubled
});

// The guard's promise: running ask-page.js again, with no new Ask page, adds no document or window listener.
// (An Ask page itself may add its own, e.g. one htmx:beforeCleanupElement listener removed on cleanup.)
test('running the Ask script again with no new Ask page adds no document or window listener', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => {
    window.__swappedScriptLoaded = false;
    // `load` does not bubble, so listen in the capture phase; added before the patch below, so it is not counted.
    document.addEventListener('load', (e) => {
      if (e.target && e.target.tagName === 'SCRIPT' && /ask-page\.js/.test(e.target.src) && e.target.closest('#main')) window.__swappedScriptLoaded = true;
    }, true);
    window.__listeners = [];
    ['document', 'window'].forEach((k) => {
      const t = k === 'document' ? document : window;
      const orig = t.addEventListener.bind(t);
      t.addEventListener = (type, fn, o) => { window.__listeners.push(k + ':' + type); return orig(type, fn, o); };
    });
  });
  await swap(page, '<p>No Ask page here.</p>' + SCRIPT);
  await expect(page.locator('#main')).toContainText('No Ask page here.');
  // The listener check only means something once the swapped script has run: wait for its `load` event.
  await expect.poll(() => page.evaluate(() => window.__swappedScriptLoaded)).toBe(true);
  expect(await page.evaluate(() => window.__listeners)).toEqual([]);
});

test('a swapped-in Ask page that is mid-answer re-attaches to its stream', async ({ page }, testInfo) => {
  const log = await open(page, testInfo);
  await swap(page, FRESH.replace('%RUNNING%', 'true').replace('%LIVE%', 'data-ask-live="true"'));
  await expect(page.locator('[data-ask-answer]')).toHaveText('An answer.');
  expect(log.events).toEqual(['/api/agent/sessions/s2/events']);
});

test('setting up the same Ask page twice is harmless', async ({ page }, testInfo) => {
  const log = await open(page, testInfo);
  await swap(page, FRESH.replace('%RUNNING%', 'false').replace('%LIVE%', ''));
  await expect(page.locator('[data-ask-page][data-ask-session="s2"]')).toHaveAttribute('aria-busy', /^(true|false)$/);
  // a second load pass over the same element (an htmx re-process, or the script run again)
  await page.evaluate(() => { window.htmx.process(document.querySelector('[data-ask-page]')); document.querySelector('[data-ask-page]').dispatchEvent(new CustomEvent('htmx:load', { bubbles: true, detail: { elt: document.querySelector('[data-ask-page]') } })); });
  await page.getByLabel('Follow-up question').fill('Once');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('An answer.');
  expect(log.messages).toHaveLength(1);
});
