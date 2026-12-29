// Restored pages are set up again (oconeco-ui#335, round 3). htmx's history cache stores the page as an HTML
// string, so anything a script wrote into an attribute comes back on a NEW element that no listener is
// attached to. view-prefs-toolbar.js and ask-page.js used to decide "already set up" from such an attribute
// (data-view-prefs-panel-bound, data-ask-bound), so a restored filter panel / Ask page was left dead.
//
// Two ways in, per widget: (a) the string round trip itself (save #main's innerHTML, swap other content in,
// swap the saved string back), and (b) a real htmx Back on a fake http origin (history restore needs a real
// origin, not file://), as back-restore.spec.js does.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { fixtureUrl, swapIn, stubFrag } = require('./helpers');

const ORIGIN = 'http://app.test';
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const JS = '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js/';
const read = (p) => fs.readFileSync(p);

let pageErrors;
test.beforeEach(async ({ page }) => {
  await stubFrag(page);
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const sse = (events) => events.map(([name, data]) => 'event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n').join('');

const PANEL = '<form><details id="fp" data-view-prefs-filter-panel><summary>Filters</summary>x</details>'
  + '<input id="fpi" data-view-prefs-filter-panel-input value="false"></form>';
const ASK = (running, live, text) => '<section data-ask-page data-ask-session="s1" data-ask-running="' + running + '" aria-label="Ask">'
  + '<div data-ask-log role="log"><div data-ask-question>First</div><div data-ask-answer ' + (live ? 'data-ask-live="true"' : '') + '>' + text + '</div></div>'
  + '<form data-ask-form><input type="text" aria-label="Follow-up question"><button type="submit">Send</button></form></section>';

// Fake app: /filters and /ask are full pages (htmx in <head>, widget scripts at the end of <main>);
// /other is the fragment the link swaps in with a pushed URL, so Back has something to restore.
async function serve(page, htmxDir, ask) {
  const htmxJs = read(path.join(NODE_MODULES, htmxDir, 'dist/htmx.js'));
  if (ask) await routeApi(page, ask);
  await page.route(`${ORIGIN}/**`, (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const ok = (body, type) => route.fulfill({ status: 200, contentType: type, body, headers: { 'cache-control': 'no-store' } });
    if (u.pathname.startsWith('/api/')) return route.fallback(); // routeApi's handler
    if (u.pathname === '/htmx.js') return ok(htmxJs, 'text/javascript');
    if (u.pathname.startsWith('/oconeco/js/')) return ok(read(path.join(LIB, path.basename(u.pathname))), 'text/javascript');
    if (u.pathname === '/other') return ok('<p id="other">other page</p>', 'text/html');
    if (u.pathname === '/filters' || u.pathname === '/ask') {
      const body = u.pathname === '/filters'
        ? PANEL + '<script src="/oconeco/js/view-prefs-toolbar.js"></script>'
        : ask.html + '<script src="/oconeco/js/working.js"></script><script src="/oconeco/js/markdown-lite.js"></script><script src="/oconeco/js/ask-page.js"></script>';
      return ok('<!doctype html><html><head><title>t</title><script src="/htmx.js"></script></head><body>'
        + '<a id="go" href="/other" hx-get="/other" hx-target="#main" hx-push-url="true">other</a><main id="main">' + body + '</main></body></html>', 'text/html');
    }
    return route.fulfill({ status: 404, body: 'nope' });
  });
}

// The agent endpoints the Ask page talks to, on whatever origin the page has.
async function routeApi(page, ask) {
  await page.route('**/api/agent/sessions/**', (route) => {
    const req = route.request();
    const m = new URL(req.url()).pathname.match(/^\/api\/agent\/sessions\/([^/]+)\/(messages|events)$/);
    if (m && m[2] === 'messages') { ask.messages.push({ session: m[1], body: JSON.parse(req.postData()) }); return route.fulfill({ status: 202, body: '' }); }
    if (m && m[2] === 'events') {
      ask.events++;
      const frames = ask.events === 1 && ask.firstEvents ? ask.firstEvents : [['token', { content: ask.answer }], ['done', { status: 'DONE' }]];
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body: sse(frames) });
    }
    return route.fulfill({ status: 404, body: '' });
  });
}

// swapIn, then wait for htmx to settle: htmx fires htmx:load (what sets widgets up) on settle, after the swap.
async function swapSettled(page, target, html) {
  await page.evaluate(() => { window.__settled = new Promise((r) => document.body.addEventListener('htmx:afterSettle', r, { once: true })); });
  await swapIn(page, target, html);
  await page.evaluate(() => window.__settled);
}

async function back(page) {
  await page.evaluate(() => new Promise((resolve) => {
    document.body.addEventListener('htmx:historyRestore', () => resolve(), { once: true });
    history.back();
  }));
}

test.describe('filter panel (view-prefs-toolbar.js)', () => {
  test('after the saved page is swapped back in, opening the panel updates its hidden input', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('view-prefs-swap.html', testInfo));
    await swapIn(page, '#main', PANEL + '<script src="' + JS + 'view-prefs-toolbar.js"></script>');
    await expect(page.locator('#fp')).toHaveAttribute('data-view-prefs-panel-bound', ''); // set up while live
    const saved = await page.evaluate(() => document.getElementById('main').innerHTML); // what htmx's history cache stores
    await swapSettled(page, '#main', '<p id="other">other</p>');
    await swapSettled(page, '#main', saved);
    await page.click('#fp > summary');
    await expect(page.locator('#fpi')).toHaveValue('true');
    await page.click('#fp > summary');
    await expect(page.locator('#fpi')).toHaveValue('false');
  });

  test('after a real Back, opening the panel updates its hidden input', async ({ page }, testInfo) => {
    await serve(page, testInfo.project.metadata.htmxDir, null);
    await page.goto(ORIGIN + '/filters');
    await expect(page.locator('#fp')).toHaveAttribute('data-view-prefs-panel-bound', '');
    await page.click('#go');
    await expect(page.locator('#other')).toBeAttached();
    await back(page);
    await expect(page.locator('#fp')).toBeAttached();
    await page.click('#fp > summary');
    await expect(page.locator('#fpi')).toHaveValue('true');
  });

  test('a live panel set up twice still toggles once per change', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('view-prefs-swap.html', testInfo));
    await swapIn(page, '#main', PANEL + '<script src="' + JS + 'view-prefs-toolbar.js"></script>');
    await expect(page.locator('#fp')).toHaveAttribute('data-view-prefs-panel-bound', '');
    await page.evaluate(() => {
      const fp = document.getElementById('fp');
      window.__writes = 0; // each toggle handler run looks the input up once
      const form = fp.closest('form');
      const find = form.querySelector.bind(form);
      form.querySelector = (sel) => { if (/filter-panel-input/.test(sel)) window.__writes++; return find(sel); };
      fp.dispatchEvent(new CustomEvent('htmx:load', { bubbles: true, detail: { elt: fp } }));
      document.dispatchEvent(new CustomEvent('htmx:load', { detail: { elt: document.body } }));
    });
    await page.click('#fp > summary');
    await expect(page.locator('#fpi')).toHaveValue('true');
    expect(await page.evaluate(() => window.__writes)).toBe(1);
  });
});

test.describe('Ask page (ask-page.js)', () => {
  const askState = (answer, firstEvents) => ({ html: '', messages: [], events: 0, answer, firstEvents });

  test('after the saved page is swapped back in, a follow-up posts to its session', async ({ page }, testInfo) => {
    const ask = askState('A reply.');
    await routeApi(page, ask);
    await page.goto(fixtureUrl('ask-swap.html', testInfo));
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
    await expect(page.locator('[data-ask-page]')).toHaveAttribute('data-ask-bound', '');
    const saved = await page.evaluate(() => document.getElementById('main').innerHTML);
    await swapSettled(page, '#main', '<p id="other">other</p>');
    await swapSettled(page, '#main', saved);
    await page.getByLabel('Follow-up question').fill('And then?');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('A reply.');
    expect(ask.messages).toEqual([{ session: 's1', body: { message: 'And then?' } }]);
  });

  test('after a real Back, a follow-up posts once and the new answer shows', async ({ page }, testInfo) => {
    const ask = askState('A reply.');
    ask.html = ASK('false', false, 'Earlier answer.');
    await serve(page, testInfo.project.metadata.htmxDir, ask);
    await page.goto(ORIGIN + '/ask');
    await expect(page.locator('[data-ask-page]')).toHaveAttribute('data-ask-bound', '');
    await page.click('#go');
    await expect(page.locator('#other')).toBeAttached();
    await back(page);
    await expect(page.locator('[data-ask-page]')).toBeAttached();
    await page.getByLabel('Follow-up question').fill('And then?');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('A reply.');
    expect(ask.messages).toEqual([{ session: 's1', body: { message: 'And then?' } }]);
  });

  test('after a real Back to a page that was mid-answer, the answer is not doubled', async ({ page }, testInfo) => {
    // the first stream delivers a partial answer and stays open; the second (after Back) replays the whole answer
    const ask = askState('Full answer.', [['token', { content: 'Full ans' }]]);
    ask.html = ASK('true', true, '');
    await serve(page, testInfo.project.metadata.htmxDir, ask);
    await page.goto(ORIGIN + '/ask');
    await expect(page.locator('[data-ask-answer]')).toHaveText('Full ans');
    await page.click('#go');
    await expect(page.locator('#other')).toBeAttached();
    await back(page);
    await expect(page.locator('[data-ask-page]')).toBeAttached();
    await expect(page.locator('[data-ask-answer]')).toHaveText('Full answer.');
    await expect(page.locator('[data-ask-page]')).toHaveAttribute('aria-busy', 'false');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-ask-answer]')).toHaveText('Full answer.');
  });

  test('an Ask page set up twice opens one stream and posts once', async ({ page }, testInfo) => {
    const ask = askState('A reply.');
    ask.html = ASK('false', false, 'Earlier answer.');
    await serve(page, testInfo.project.metadata.htmxDir, ask);
    await page.goto(ORIGIN + '/ask');
    await expect(page.locator('[data-ask-page]')).toHaveAttribute('data-ask-bound', '');
    await page.evaluate(() => {
      const el = document.querySelector('[data-ask-page]');
      el.dispatchEvent(new CustomEvent('htmx:load', { bubbles: true, detail: { elt: el } }));
    });
    await page.getByLabel('Follow-up question').fill('Once');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-ask-answer]').nth(1)).toHaveText('A reply.');
    expect(ask.messages).toHaveLength(1);
    expect(ask.events).toBe(1);
  });
});
