// oconeco/table-search (oconeco-ui#192): the smart search box. Typing filters the table in place (filters.js)
// and drops up to 8 suggestions (table-search.js) from the app's suggest endpoint. TableSearchFragmentTest pins
// the real template's markup; this spec drives that markup (mirrored below, same attributes) through the real
// table-search.js, filters.js and keymap.js in a real browser, against a fake server, on all three htmx builds.
//
// Pages are served by page.route() on a fake http origin, like filters.spec.js. Set TABLE_SEARCH_SHOTS=<dir> to
// also write the screenshot the PR body shows.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const LIB_JS = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');

const ROWS = [
  { id: 1, name: 'Quarterly report', desc: 'Totals by region, with the notes from the March review' },
  { id: 2, name: 'Report card', desc: 'Per-student marks' },
  { id: 3, name: 'Budget', desc: 'The annual REPORT of spend against plan' },
  { id: 4, name: 'Roadmap', desc: 'Next four quarters' },
  { id: 5, name: 'Reporting guide', desc: 'How to read the report tables' },
  { id: 6, name: 'Retro notes', desc: 'What went well' },
  { id: 7, name: 'Report archive', desc: 'Old reports, 2019 to 2023' },
  { id: 8, name: 'Reporter list', desc: 'Who files a report' },
  { id: 9, name: 'Reports inbox', desc: 'New report submissions' },
  { id: 10, name: 'Reportable events', desc: 'Events that must be reported' },
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const matches = (q) => ROWS.filter((r) => (r.name + ' ' + r.desc).toLowerCase().includes(q.trim().toLowerCase()));

// What oconeco/table renders for an in-place table: the wrapper holds the rows.
function wrap(q, sort) {
  const rows = matches(q);
  const body = rows.length
    ? rows.map((r) => `<tr><td>${esc(r.name)}</td></tr>`).join('')
    : '<tr><td data-empty>No rows.</td></tr>';
  return `<div id="t-wrap" data-sort="${esc(sort)}"><div id="t-loading" class="htmx-indicator">Loading</div>` +
    `<table id="t"><thead><tr><th>Name</th></tr></thead><tbody>${body}</tbody></table><div data-count>${rows.length} items</div></div>`;
}

// What oconeco/table-search :: suggestions renders (the endpoint contract in the template's comment).
function suggestions(q) {
  return matches(q).map((r) =>
    `<li role="option" data-href="/desk/${r.id}"><span data-suggest-title>${esc(r.name)}</span>` +
    `<span data-suggest-snippet>${esc(r.desc)}</span></li>`).join('');
}

// The markup of oconeco/table-search :: box.
function pageHtml(q, sort) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>table search</title>
<style>
  [hidden]{display:none!important} .htmx-indicator{opacity:0} .htmx-request .htmx-indicator,.htmx-request.htmx-indicator{opacity:1}
  body{font:14px system-ui;margin:16px;max-width:560px;color:#1f2933}
  form{padding:8px 0} [data-table-search]{position:relative}
  input{font:inherit;padding:6px 8px;width:100%;box-sizing:border-box}
  ul[role=listbox]{position:absolute;left:0;right:0;top:100%;margin:4px 0 0;padding:4px 0;list-style:none;background:#fff;border:1px solid #9aa5b1;border-radius:8px;box-shadow:0 4px 12px #0003;z-index:5}
  [role=option]{padding:6px 12px;cursor:pointer} [role=option][aria-selected=true]{background:#e4e7eb}
  [data-suggest-title]{display:block;font-weight:600} [data-suggest-snippet]{display:block;font-size:12px;color:#52606d}
  mark{background:#fcb80655;color:inherit;border-radius:2px}
  .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  table{border-collapse:collapse;width:100%} td,th{border-bottom:1px solid #e4e7eb;padding:4px 8px;text-align:left}
</style>
<script src="/htmx.js"></script><script src="/tinykeys.js"></script><script src="/lib/keymap.js"></script>
<script src="/lib/filters.js"></script><script src="/lib/table-search.js"></script></head><body>
<form id="desk-search-form" method="get" action="/desk" role="search" data-filters-form data-filters-panel="desk-search"
      hx-get="/desk" hx-target="#t-wrap" hx-indicator="#t-loading" hx-swap="outerHTML" hx-push-url="true"
      hx-trigger="filters:apply" hx-sync="this:replace">
  <div data-table-search data-table-search-url="/desk/suggest">
    <input type="text" id="desk-search" name="q" value="${esc(q)}" data-table-search-input placeholder="Search title and description"
           aria-label="Search title and description" aria-controls="desk-search-list" role="combobox" aria-autocomplete="list"
           aria-expanded="false" autocomplete="off" spellcheck="false">
    <ul id="desk-search-list" role="listbox" hidden data-table-search-list></ul>
    <div role="status" aria-live="polite" class="sr-only" data-table-search-status></div>
  </div>
  <noscript><button type="submit" id="apply">Search</button></noscript>
</form>
${wrap(q, sort)}
<a id="sort-link" href="/desk?sort=name,desc" hx-get="/desk?sort=name,desc" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true">Name</a>
</body></html>`;
}

let requests;

async function setup(page, testInfo) {
  requests = [];
  page.on('pageerror', (e) => { throw e; });
  const htmxJs = fs.readFileSync(path.join(NODE_MODULES, testInfo.project.metadata.htmxDir, 'dist/htmx.js'));
  const tinykeys = fs.readFileSync(path.join(NODE_MODULES, 'tinykeys/dist/tinykeys.umd.js'));
  await page.route(`${ORIGIN}/**`, (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const serve = (body, type = 'text/html') => route.fulfill({ status: 200, contentType: type, body });
    if (u.pathname === '/htmx.js') return serve(htmxJs, 'text/javascript');
    if (u.pathname === '/tinykeys.js') return serve(tinykeys, 'text/javascript');
    if (u.pathname.startsWith('/lib/')) return serve(fs.readFileSync(path.join(LIB_JS, path.basename(u.pathname))), 'text/javascript');
    requests.push(u.pathname + u.search);
    const q = u.searchParams.get('q') || '';
    if (u.pathname === '/desk/suggest') return serve(suggestions(q));
    const detail = u.pathname.match(/^\/desk\/(\d+)$/);
    if (detail) return serve(`<!doctype html><title>detail</title><h1 id="detail">Row ${detail[1]}</h1>`);
    const isHx = req.headers()['hx-request'] === 'true' && req.headers()['hx-history-restore-request'] !== 'true';
    return serve(isHx ? wrap(q, u.searchParams.get('sort') || '') : pageHtml(q, u.searchParams.get('sort') || ''));
  });
}

const input = (p) => p.locator('#desk-search');
const options = (p) => p.locator('#desk-search-list [role=option]');
const rowNames = (p) => p.locator('#t tbody tr td:first-child').allTextContents();
const suggestCalls = () => requests.filter((r) => r.startsWith('/desk/suggest')).length;

test('typing filters the table in place and shows suggestions with the match highlighted', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  expect(await rowNames(page)).toHaveLength(10);
  await expect(input(page)).toHaveAttribute('aria-expanded', 'false');

  await input(page).pressSequentially('report', { delay: 20 });
  await expect(options(page).first()).toBeVisible();
  await expect(input(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#desk-search-list')).toHaveAttribute('role', 'listbox');
  await expect(options(page)).toHaveCount(8); // 9 rows match "report"; the list is capped at 8
  await expect(page.locator('[data-table-search-status]')).toHaveText('8 suggestions');
  await expect(options(page).first().locator('mark').first()).toHaveText(/^report$/i); // the typed word, whatever the case
  await expect(options(page).first().locator('[data-suggest-snippet]')).toContainText('Totals by region');

  await expect.poll(async () => (await rowNames(page)).length).toBe(matches('report').length); // the table filtered, with no click
  expect(new URL(page.url()).searchParams.get('q')).toBe('report');
  expect(new URL(ORIGIN + requests.filter((r) => r.startsWith('/desk?')).pop()).searchParams.has('page')).toBe(false);
  if (process.env.TABLE_SEARCH_SHOTS) {
    await page.screenshot({ path: path.join(process.env.TABLE_SEARCH_SHOTS, 'table-search-suggestions.png'), clip: { x: 0, y: 0, width: 600, height: 470 } });
  }
});

test('debounced: one suggest request per burst of typing, none for blank text', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await input(page).pressSequentially('repo', { delay: 20 });
  expect(suggestCalls()).toBe(0); // still inside the 300 ms window
  await expect(options(page).first()).toBeVisible();
  expect(suggestCalls()).toBe(1);
  await input(page).fill('   ');
  await expect(input(page)).toHaveAttribute('aria-expanded', 'false'); // blank closes the list at once
  await page.waitForTimeout(400);
  expect(suggestCalls()).toBe(1);
});

test('Down then Enter opens that row\'s detail page; Up goes back to the typed text', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await input(page).pressSequentially('retro', { delay: 10 });
  await expect(options(page)).toHaveCount(1);
  await expect(input(page)).not.toHaveAttribute('aria-activedescendant', /.+/);

  await page.keyboard.press('ArrowDown');
  const id = await options(page).first().getAttribute('id');
  await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
  await expect(input(page)).toHaveAttribute('aria-activedescendant', id);
  await page.keyboard.press('ArrowUp');
  await expect(input(page)).not.toHaveAttribute('aria-activedescendant', /.+/);
  await expect(options(page).first()).toHaveAttribute('aria-selected', 'false');

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#detail')).toHaveText('Row 6');
  expect(new URL(page.url()).pathname).toBe('/desk/6');
});

test('Enter with no suggestion selected only applies the search; it does not navigate', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await input(page).pressSequentially('road', { delay: 10 });
  await expect(options(page)).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect.poll(() => rowNames(page)).toEqual(['Roadmap']);
  expect(new URL(page.url()).pathname).toBe('/desk');
  expect(new URL(page.url()).searchParams.get('q')).toBe('road');
});

test('Esc closes the list and keeps the text and focus; a second Esc leaves the box', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await input(page).pressSequentially('report', { delay: 10 });
  await expect(options(page).first()).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.locator('#desk-search-list')).toBeHidden();
  await expect(input(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue('report');

  await page.keyboard.press('Escape');
  await expect(input(page)).not.toBeFocused();
  await expect(input(page)).toHaveValue('report');
});

test('Ctrl+/ focuses the box; single letters typed in it fire no shortcut; Down on a closed list reopens it', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await expect(input(page)).not.toBeFocused();
  await page.keyboard.press('Control+/');
  await expect(input(page)).toBeFocused();

  await page.evaluate(() => {
    window.__keys = [];
    ['f', 'j', 'x', 'e', 'o', '?'].forEach((k) => window.keymap.register({ id: 'probe-' + k, scope: 'global', keys: [k === '?' ? 'Shift+?' : k], label: k, handler: () => window.__keys.push(k) }));
  });
  await page.keyboard.type('fjxeo?');
  expect(await page.evaluate(() => window.__keys)).toEqual([]);
  await expect(input(page)).toHaveValue('fjxeo?');

  await input(page).fill('report');
  await expect(options(page).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#desk-search-list')).toBeHidden();
  await page.keyboard.press('ArrowDown');
  await expect(options(page).first()).toBeVisible();
});

test('a click on a suggestion opens it; a suggestion pointing off the site is ignored', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await input(page).pressSequentially('budget', { delay: 10 });
  await expect(options(page)).toHaveCount(1);
  await page.evaluate(() => {
    const bad = document.querySelector('#desk-search-list [role=option]').cloneNode(true);
    bad.id = 'bad'; bad.setAttribute('data-href', 'https://evil.example/x');
    document.querySelector('#desk-search-list').appendChild(bad);
  });
  await page.locator('#bad').click();
  await page.waitForTimeout(200);
  expect(new URL(page.url()).hostname).toBe('app.test');
  expect(new URL(page.url()).pathname).toBe('/desk');
  await options(page).first().click();
  await expect(page.locator('#detail')).toHaveText('Row 3');
});

test('a slow answer to an old keystroke never overwrites the list for the new text', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.route(`${ORIGIN}/desk/suggest*`, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q');
    if (q === 'rep') await new Promise((r) => setTimeout(r, 800));
    await route.fulfill({ status: 200, contentType: 'text/html', body: suggestions(q) });
  });
  await page.goto(`${ORIGIN}/desk`);
  await input(page).pressSequentially('rep', { delay: 10 });
  await page.waitForTimeout(450); // the slow request for "rep" is now in flight
  await input(page).pressSequentially('ort', { delay: 10 });
  await expect(options(page).first()).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(page.locator('[data-table-search-status]')).toHaveText('8 suggestions');
  await expect(options(page).first().locator('mark').first()).toHaveText(/^report$/i);
});

test('Enter pressed before the suggestions arrive applies the search and the list never opens afterwards', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await input(page).pressSequentially('road', { delay: 10 });
  await page.keyboard.press('Enter'); // inside the 300 ms window: no suggest request has gone out yet
  await expect.poll(() => rowNames(page)).toEqual(['Roadmap']);
  await page.waitForTimeout(600);
  expect(suggestCalls()).toBe(0);
  await expect(page.locator('#desk-search-list')).toBeHidden();
  await expect(input(page)).toHaveAttribute('aria-expanded', 'false');
});

test('ArrowDown, then more typing, then Enter at once searches the new text; the old highlighted suggestion is not opened', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await input(page).pressSequentially('report', { delay: 10 });
  await expect(options(page)).toHaveCount(8);
  await page.keyboard.press('ArrowDown');
  await expect(options(page).first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.type('s');
  await page.keyboard.press('Enter'); // before the 300 ms refresh: the list on screen is still the one for "report"
  await expect(input(page)).not.toHaveAttribute('aria-activedescendant', /.+/);
  await expect.poll(() => rowNames(page)).toEqual(['Report archive', 'Reports inbox']);
  await page.waitForTimeout(500);
  expect(new URL(page.url()).pathname).toBe('/desk'); // no navigation to /desk/1
  expect(new URL(page.url()).searchParams.get('q')).toBe('reports');
});

test('a suggestion response for an older query is dropped even when it arrives after the newer one', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  let roadCalls = 0;
  await page.route(`${ORIGIN}/desk/suggest*`, async (route) => {
    const q = new URL(route.request().url()).searchParams.get('q');
    if (q === 'road') roadCalls++;
    if (q === 'road') await new Promise((r) => setTimeout(r, 900)); // the old query answers last
    await route.fulfill({ status: 200, contentType: 'text/html', body: suggestions(q) });
  });
  await page.goto(`${ORIGIN}/desk`);
  await input(page).pressSequentially('road', { delay: 10 });
  await expect.poll(() => roadCalls).toBe(1); // "road" is in flight and slow
  await input(page).fill('retro');
  await expect(options(page)).toHaveCount(1);
  await expect(options(page).first()).toContainText('Retro notes');
  await page.waitForTimeout(1100); // the "road" answer lands now
  await expect(options(page)).toHaveCount(1);
  await expect(options(page).first()).toContainText('Retro notes');
  await expect(page.locator('[data-table-search-status]')).toHaveText('1 suggestion');
});
