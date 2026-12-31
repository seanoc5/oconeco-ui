// The Ask page after the browser's Back button (oconeco-ui#391). htmx's history cache stores the page as an HTML
// string, so a restored Ask page is a NEW element with no listeners. These specs use a real htmx Back on a fake http
// origin (history restore needs a real origin, not file://, as back-restore.spec.js does).
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const read = (p) => fs.readFileSync(p);
const MD = '# Heading\n\n- first item\n- second item\n\nSee [the docs](https://example.com/docs).';

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const sse = (events) => events.map(([name, data]) => 'event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n').join('');

const ASK = (running, answer, extra) => '<section data-ask-page data-ask-session="s1" data-ask-running="' + running + '" aria-label="Ask">'
  + '<div data-working></div>'
  + '<button type="button" data-ask-markdown></button>'
  + '<div data-ask-log role="log"><div data-ask-question>First</div><div data-ask-answer>' + answer + '</div></div>'
  + '<form data-ask-form><input type="text" aria-label="Follow-up question"><button type="submit">Send</button></form></section>' + (extra || '');

// state.answerFrames: frames of every stream after the first; state.first: 'hang' (first stream never ends) or frames.
async function setup(page, htmxDir, state) {
  const htmxJs = read(path.join(NODE_MODULES, htmxDir, 'dist/htmx.js'));
  await page.route(`${ORIGIN}/**`, async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const ok = (body, type) => route.fulfill({ status: 200, contentType: type, body, headers: { 'cache-control': 'no-store' } });
    const m = u.pathname.match(/^\/api\/agent\/sessions\/([^/]+)\/(messages|events)$/);
    if (m && m[2] === 'messages') {
      state.messages.push({ session: m[1], body: JSON.parse(req.postData()) });
      if (state.holdPost) await state.holdPost; // keep the POST pending
      const status = state.postStatuses ? state.postStatuses.shift() : 202;
      return route.fulfill({ status: status || 202, body: '' });
    }
    if (m && m[2] === 'events') {
      state.events++;
      if (state.events === 1 && state.first === 'hang') return; // an answer still in flight: never answered
      const frames = state.events === 1 && state.first ? state.first : state.frames;
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body: sse(frames) });
    }
    if (u.pathname === '/htmx.js') return ok(htmxJs, 'text/javascript');
    if (u.pathname.startsWith('/oconeco/js/')) return ok(read(path.join(LIB, path.basename(u.pathname))), 'text/javascript');
    if (u.pathname === '/other') return ok('<p id="other">other page</p>', 'text/html');
    if (u.pathname === '/ask') {
      return ok('<!doctype html><html><head><title>t</title><script src="/htmx.js"></script></head><body>'
        + '<a id="go" href="/other" hx-get="/other" hx-target="#main" hx-push-url="true">other</a><main id="main">' + state.html
        + '<script src="/oconeco/js/working.js"></script><script src="/oconeco/js/markdown-lite.js"></script><script src="/oconeco/js/ask-page.js"></script></main></body></html>', 'text/html');
    }
    return route.fulfill({ status: 404, body: 'nope' });
  });
}

const state = (over) => Object.assign({ html: ASK('false', MD), messages: [], events: 0, frames: [['token', { content: 'A reply.' }], ['done', { status: 'DONE' }]] }, over);

async function leaveAndBack(page) {
  await page.click('#go');
  await expect(page.locator('#other')).toBeAttached();
  await page.evaluate(() => new Promise((resolve) => {
    document.body.addEventListener('htmx:historyRestore', () => resolve(), { once: true });
    history.back();
  }));
  await expect(page.locator('[data-ask-page]')).toBeAttached();
}

const form = (page) => page.getByLabel('Follow-up question');

test('after a real Back, a follow-up posts once and its answer shows', async ({ page }, testInfo) => {
  const s = state();
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await expect(page.locator('[data-ask-answer] h2')).toHaveText('Heading');
  await leaveAndBack(page);
  await form(page).fill('And then?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('A reply.');
  await page.waitForTimeout(200);
  expect(s.messages).toEqual([{ session: 's1', body: { message: 'And then?' } }]);
  expect(s.events).toBe(1);
});

test('after a real Back, a finished answer keeps its heading, list and link, and the Markdown button still works', async ({ page }, testInfo) => {
  const s = state();
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await expect(page.locator('[data-ask-answer] h2')).toHaveText('Heading');
  await leaveAndBack(page);
  const answer = page.locator('[data-ask-answer]').first();
  await expect(answer.locator('h2')).toHaveText('Heading');
  await expect(answer.locator('li')).toHaveText(['first item', 'second item']);
  await expect(answer.locator('a')).toHaveAttribute('href', 'https://example.com/docs');
  const btn = page.locator('[data-ask-markdown]');
  await expect(btn).toHaveText('Markdown: on');
  await btn.click(); // off: the raw Markdown characters, exactly as the model wrote them
  await expect(btn).toHaveText('Markdown: off');
  await expect(answer).toHaveText(MD);
  await expect(answer.locator('h2')).toHaveCount(0);
  await btn.click(); // and back on
  await expect(answer.locator('li')).toHaveCount(2);
});

test('after a real Back to a page left during a follow-up, the form is usable and the answer shows once', async ({ page }, testInfo) => {
  const s = state({ first: 'hang', frames: [['token', { content: 'Full answer.' }], ['done', { status: 'DONE' }]] });
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await form(page).fill('Second?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-question]').nth(1)).toHaveText('Second?');
  await expect(form(page)).toBeDisabled(); // left while the follow-up is in flight
  await leaveAndBack(page);
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('Full answer.');
  await expect(page.locator('[data-ask-page]')).toHaveAttribute('aria-busy', 'false');
  await expect(page.locator('[data-working]')).toBeHidden();
  await expect(form(page)).toBeEnabled();
  await form(page).fill('Third?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-answer]').nth(2)).toHaveText('Full answer.');
  expect(s.messages.map((m) => m.body.message)).toEqual(['Second?', 'Third?']);
  await expect(page.locator('[data-ask-answer]')).toHaveCount(3);
});

test('after a real Back to a page that was mid-answer, the answer shows once', async ({ page }, testInfo) => {
  // the page is served mid-answer (running=true); the second stream, after Back, replays the whole answer
  const s = state({ html: ASK('true', '').replace('<div data-ask-answer>', '<div data-ask-answer data-ask-live="true">'),
    first: 'hang', frames: [['token', { content: 'Full answer.' }], ['done', { status: 'DONE' }]] });
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await expect.poll(() => s.events).toBe(1);
  await page.evaluate(() => { document.querySelector('[data-ask-live]').textContent = 'Full ans'; }); // what had arrived
  await leaveAndBack(page);
  await expect(page.locator('[data-ask-answer]')).toHaveText('Full answer.');
  await expect(page.locator('[data-ask-page]')).toHaveAttribute('aria-busy', 'false');
  await page.waitForTimeout(300);
  await expect(page.locator('[data-ask-answer]')).toHaveText('Full answer.');
  expect(s.events).toBe(2);
});

test('setting up the same live Ask page twice stays harmless: one stream, one post', async ({ page }, testInfo) => {
  const s = state();
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await expect(page.locator('[data-ask-page]')).toHaveAttribute('aria-busy', 'false');
  await page.evaluate(() => {
    const el = document.querySelector('[data-ask-page]');
    el.dispatchEvent(new CustomEvent('htmx:load', { bubbles: true, detail: { elt: el } }));
    window.htmx.process(el);
  });
  await form(page).fill('Once');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('A reply.');
  expect(s.messages).toHaveLength(1);
  expect(s.events).toBe(1);
});

test('a failed send, then Back: the failed question shows no answer, no stream opens, and the form works', async ({ page }, testInfo) => {
  const s = state({ postStatuses: [500, 202], frames: [['token', { content: 'Fresh answer.' }], ['done', { status: 'DONE' }]] });
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await form(page).fill('Fails?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-note]')).toHaveCount(1);
  await expect(page.locator('[data-ask-live]')).toHaveCount(0);
  await leaveAndBack(page);
  await page.waitForTimeout(300);
  expect(s.events).toBe(0);
  await expect(page.locator('[data-ask-question]').nth(1)).toHaveText('Fails?');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('');
  await expect(form(page)).toBeEnabled();
  await form(page).fill('Works?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-answer]').nth(2)).toHaveText('Fresh answer.');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('');
});

test('a failed send followed by a successful follow-up puts the answer under the right question', async ({ page }, testInfo) => {
  const s = state({ postStatuses: [500, 202], frames: [['token', { content: 'Right answer.' }], ['done', { status: 'DONE' }]] });
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await form(page).fill('Fails?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-note]')).toHaveCount(1);
  await form(page).fill('Works?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-answer]').nth(2)).toHaveText('Right answer.');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('');
  await expect(page.locator('[data-ask-live]')).toHaveCount(0);
});

test('after Back to a page left mid-answer with steps, the replay shows one step log for that answer and earlier ones keep theirs', async ({ page }, testInfo) => {
  const steps = '<details data-ask-steps><summary data-ask-steps-summary>Steps</summary><ol data-ask-steps-list></ol></details>';
  const html = ASK('true', '').replace('<div data-ask-question>First</div>', '<div data-ask-question>First</div>' + steps.replace('Steps', 'Earlier steps'))
    .replace('<div data-ask-answer></div>', '<div data-ask-answer>Done.</div><div data-ask-question>Second</div>' + steps + '<div data-ask-answer data-ask-live="true"></div>');
  const s = state({ html, first: 'hang', frames: [['status', { message: 'Searching', step: 1, maxSteps: 5 }], ['token', { content: 'Full answer.' }], ['done', { status: 'DONE' }]] });
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await expect.poll(() => s.events).toBe(1);
  await leaveAndBack(page);
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('Full answer.');
  await expect(page.locator('[data-ask-steps]')).toHaveCount(2);
  await expect(page.locator('[data-ask-steps]').first().locator('summary')).toHaveText('Earlier steps');
});

test('leaving while the POST is still pending, then Back: no stream, no old answer under the new question, a note, and the form works', async ({ page }, testInfo) => {
  let release;
  const s = state({ holdPost: new Promise((r) => { release = r; }), frames: [['token', { content: 'Fresh answer.' }], ['done', { status: 'DONE' }]] });
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await form(page).fill('Pending?');
  await page.keyboard.press('Enter');
  await expect.poll(() => s.messages.length).toBe(1);
  await expect(page.locator('[data-ask-sending]')).toHaveCount(1);
  await expect(page.locator('[data-ask-live]')).toHaveCount(0);
  await leaveAndBack(page);
  release();
  await page.waitForTimeout(300);
  expect(s.events).toBe(0);
  await expect(page.locator('[data-ask-sending], [data-ask-live]')).toHaveCount(0);
  await expect(page.locator('[data-ask-question]').nth(1)).toHaveText('Pending?');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('');
  await expect(page.locator('[data-ask-note]')).toContainText('left this page while your question was being sent');
  await expect(page.locator('[data-working]')).toBeHidden(); // no frozen "Thinking" line with a dead Stop button (#440)
  await expect(form(page)).toBeEnabled();
  await form(page).fill('Works?');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-ask-answer]').nth(2)).toHaveText('Fresh answer.');
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('');
});

test('leaving mid-stream after the POST was accepted, then Back: it still re-attaches', async ({ page }, testInfo) => {
  const s = state({ first: 'hang', frames: [['token', { content: 'Full answer.' }], ['done', { status: 'DONE' }]] });
  await setup(page, testInfo.project.metadata.htmxDir, s);
  await page.goto(ORIGIN + '/ask');
  await form(page).fill('Streaming?');
  await page.keyboard.press('Enter');
  await expect.poll(() => s.events).toBe(1);
  await expect(page.locator('[data-ask-live]')).toHaveCount(1);
  await leaveAndBack(page);
  await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('Full answer.');
  await expect(page.locator('[data-ask-page]')).toHaveAttribute('aria-busy', 'false');
  expect(s.events).toBe(2);
  expect(s.messages).toHaveLength(1);
});
