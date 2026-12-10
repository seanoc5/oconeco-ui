// oconeco/filters (oconeco-ui#191): a filter panel that applies every change at once and drives a table
// in place. The Kotlin test FilterFragmentTest pins the real template's markup; this spec drives that markup
// (mirrored below, same attributes) through the real filters.js, panel.js and keymap.js, in a real browser,
// against a fake server, on all three htmx builds. Nothing here clicks a Filter button: there is none.
//
// Pages are served by page.route() on a fake http origin, like table-count.spec.js. Set FILTERS_SHOTS=<dir>
// to also write the open/closed screenshots the PR body shows.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const LIB_JS = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');

const ROWS = [
  { name: 'alpha', stage: '0' }, { name: 'beta', stage: '1' }, { name: 'gamma', stage: '0' },
  { name: 'alphabet', stage: '2' }, { name: 'delta', stage: '1' }, { name: 'alphanumeric', stage: '0' },
];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

function filtered(q, stage) {
  return ROWS.filter((r) => r.name.includes(q) && (stage === '' || r.stage === stage));
}
const activeCount = (q, stage) => (q.trim() !== '' ? 1 : 0) + (stage !== '' ? 1 : 0);
const titleOf = (n) => (n > 0 ? `Filters (${n})` : 'Filters');

// What oconeco/table renders for an in-place table: the wrapper holds the rows and the "Loading" cue.
function wrap(q, stage, sort, size, withCount) {
  const rows = filtered(q, stage);
  const body = rows.length
    ? rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${r.stage}</td></tr>`).join('')
    : '<tr><td colspan="2" data-empty>No rows.</td></tr>';
  const count = withCount ? `<span hidden hx-swap-oob="innerHTML:#desk-filters-title">${titleOf(activeCount(q, stage))}</span>` : '';
  return `<div id="t-wrap" data-sort="${esc(sort)}" data-size="${esc(size)}"><div id="t-loading" class="htmx-indicator">Loading</div>` +
    `<table id="t"><thead><tr><th>Name</th><th>Stage</th></tr></thead><tbody>${body}</tbody></table>` +
    `<div data-count>${rows.length} items</div></div>${count}`;
}

// The markup of oconeco/panel :: panelopen around oconeco/filters :: form.
function page(q, stage, sort, size, withCount) {
  const n = activeCount(q, stage);
  const open = n > 0;
  const sel = (v) => (stage === v ? ' selected' : '');
  return `<!doctype html><html><head><meta charset="utf-8"><title>filters</title>
<style>
  [hidden]{display:none!important} .htmx-indicator{opacity:0} .htmx-request .htmx-indicator,.htmx-request.htmx-indicator{opacity:1}
  body{font:14px system-ui;margin:16px;max-width:760px;color:#1f2933}
  section{border:1px solid #b6bcc4;border-radius:8px;overflow:hidden;margin-bottom:12px}
  [data-panel-band]{display:flex;gap:8px;align-items:center;padding:6px 12px;background:#eef1f4;cursor:pointer}
  [data-panel-band] h2{font-size:14px;margin:0} [data-panel-body]{border-top:1px solid #b6bcc4}
  form{display:flex;flex-wrap:wrap;align-items:flex-end;gap:8px 16px;padding:8px 12px}
  label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#52606d} select,input{font:inherit;padding:4px 6px}
  .btn-secondary{border:1px solid #9aa5b1;background:#fff;border-radius:6px;padding:4px 10px;font-size:12px}
  table{border-collapse:collapse;width:100%} td,th{border-bottom:1px solid #e4e7eb;padding:4px 8px;text-align:left}
</style>
<script src="/htmx.js"></script><script src="/tinykeys.js"></script><script src="/lib/keymap.js"></script>
<script src="/lib/panel.js"></script><script src="/lib/filters.js"></script></head><body>
<section id="desk-filters" data-panel>
  <div data-panel-band>
    <button type="button" data-panel-toggle aria-expanded="${open}" aria-controls="desk-filters-body" aria-label="Show or hide Filters">v</button>
    <h2 id="desk-filters-title">${titleOf(n)}</h2>
  </div>
  <div id="desk-filters-body" data-panel-body${open ? '' : ' hidden'}>
    <form id="desk-filters-form" method="get" action="/desk" data-filters-form data-filters-panel="desk-filters"
          hx-get="/desk" hx-target="#t-wrap" hx-indicator="#t-loading" hx-swap="outerHTML" hx-push-url="true"
          hx-trigger="filters:apply" hx-sync="this:replace">
      <label>Stage <select name="stage"><option value="">All</option><option value="0"${sel('0')}>0</option><option value="1"${sel('1')}>1</option><option value="2"${sel('2')}>2</option></select></label>
      <label>Name <input type="text" name="q" value="${esc(q)}"></label>
      <button type="button" data-filters-clear class="btn-secondary"${n > 0 ? '' : ' hidden'}>Clear filters</button>
      <noscript><button type="submit" id="apply">Apply</button></noscript>
    </form>
  </div>
</section>
${wrap(q, stage, sort, size, withCount)}
<a id="sort-link" href="/desk?sort=name,desc" hx-get="/desk?sort=name,desc" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true">Name</a>
</body></html>`;
}

let requests;

async function setup(page, testInfo, { withCount = false } = {}) {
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
    const q = u.searchParams.get('q') || '';
    const stage = u.searchParams.get('stage') || '';
    const sort = u.searchParams.get('sort') || '';
    const size = u.searchParams.get('size') || '';
    const isHx = req.headers()['hx-request'] === 'true' && req.headers()['hx-history-restore-request'] !== 'true';
    requests.push(u.pathname + u.search);
    return serve(isHx ? wrap(q, stage, sort, size, withCount) : page_(q, stage, sort, size, withCount));
  });
}
const page_ = page;

const rowNames = (p) => p.locator('#t tbody tr td:first-child').allTextContents();
const title = (p) => p.locator('#desk-filters-title');
const open = async (p) => { await p.click('#desk-filters [data-panel-toggle]'); await expect(p.locator('#desk-filters-body')).toBeVisible(); };

test('collapsed with no filter active, open and counted with one', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await expect(title(page)).toHaveText('Filters');
  await expect(page.locator('#desk-filters-body')).toBeHidden();
  await page.goto(`${ORIGIN}/desk?stage=1`);
  await expect(title(page)).toHaveText('Filters (1)');
  await expect(page.locator('#desk-filters-body')).toBeVisible();
  await expect(page.locator('[data-filters-clear]')).toBeVisible();
});

test('a select change re-renders the table with no click, updates count and URL, and a reload shows the same rows', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await open(page);
  await expect(page.locator('[data-filters-clear]')).toBeHidden();
  expect(await rowNames(page)).toHaveLength(6);

  await page.selectOption('select[name=stage]', '0');
  await expect.poll(() => rowNames(page)).toEqual(['alpha', 'gamma', 'alphanumeric']);
  await expect(title(page)).toHaveText('Filters (1)');
  await expect(page.locator('[data-filters-clear]')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('stage')).toBe('0');

  await page.reload();
  expect(await rowNames(page)).toEqual(['alpha', 'gamma', 'alphanumeric']);
  await expect(page.locator('select[name=stage]')).toHaveValue('0');
  await expect(title(page)).toHaveText('Filters (1)');
});

test('typing applies 300 ms after the last keystroke, Enter applies at once, Esc keeps the text', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  // A fake clock, so a slow runner cannot stretch the typing past the 300 ms window (#221).
  await page.clock.install({ time: 0 });
  await page.goto(`${ORIGIN}/desk?stage=1`); // starts open
  await page.clock.pauseAt(60_000);
  const before = requests.length;
  await page.locator('input[name=q]').pressSequentially('de'); // no real delay; page time stands still
  await page.clock.runFor(299);
  expect(requests.length).toBe(before); // 299 ms after the last keystroke: nothing sent yet
  await expect(title(page)).toHaveText('Filters (2)'); // the count follows the keystroke at once
  await page.clock.runFor(1);
  await page.clock.resume(); // let htmx settle in real time
  await expect.poll(() => rowNames(page)).toEqual(['delta']);
  expect(requests.length).toBe(before + 1);

  await page.locator('input[name=q]').pressSequentially('l', { delay: 10 });
  await page.keyboard.press('Enter');
  await expect.poll(() => requests.length).toBe(before + 2);
  expect(requests[requests.length - 1]).toContain('q=del');

  await page.keyboard.press('Escape');
  await expect(page.locator('input[name=q]')).toHaveValue('del');
  await page.waitForTimeout(400);
  expect(requests.length).toBe(before + 2); // blur-after-apply and Esc send nothing more
});

test('Clear filters resets every field, applies, and hides itself', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk?stage=0&q=alpha`);
  await expect(title(page)).toHaveText('Filters (2)');
  expect(await rowNames(page)).toEqual(['alpha', 'alphanumeric']);
  await page.click('[data-filters-clear]');
  await expect.poll(() => rowNames(page)).toHaveLength(6);
  await expect(title(page)).toHaveText('Filters');
  await expect(page.locator('select[name=stage]')).toHaveValue('');
  await expect(page.locator('input[name=q]')).toHaveValue('');
  await expect(page.locator('[data-filters-clear]')).toBeHidden();
  const url = new URL(page.url());
  expect(url.searchParams.get('stage')).toBe('');
  expect(url.searchParams.get('q')).toBe('');
});

test('a filter change goes back to page 1 and keeps the current sort and size from the URL', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk?size=2&page=3&stage=1`);
  await page.click('#sort-link'); // an in-place sort changes the URL, not the filter form
  await expect(page.locator('#t-wrap')).toHaveAttribute('data-sort', 'name,desc');
  await page.selectOption('select[name=stage]', '0');
  await expect.poll(() => rowNames(page)).toEqual(['alpha', 'gamma', 'alphanumeric']);
  const sent = new URL(ORIGIN + requests[requests.length - 1]);
  expect(sent.searchParams.get('stage')).toBe('0');
  expect(sent.searchParams.get('sort')).toBe('name,desc');
  expect(sent.searchParams.has('page')).toBe(false);
  await expect(page.locator('#t-wrap')).toHaveAttribute('data-sort', 'name,desc');
});

test('a server out-of-band count wins over the client one', async ({ page }, testInfo) => {
  await setup(page, testInfo, { withCount: true });
  await page.goto(`${ORIGIN}/desk`);
  await open(page);
  await page.selectOption('select[name=stage]', '2');
  await expect.poll(() => rowNames(page)).toEqual(['alphabet']);
  await expect(title(page)).toHaveText('Filters (1)');
  await expect(page.locator('#desk-filters-title ~ span, #desk-filters-title span')).toHaveCount(0);
});

test('Back restores the form from the URL', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await open(page);
  await page.selectOption('select[name=stage]', '1');
  await expect.poll(() => rowNames(page)).toEqual(['beta', 'delta']);
  await page.selectOption('select[name=stage]', '2');
  await expect.poll(() => rowNames(page)).toEqual(['alphabet']);
  await page.goBack();
  await expect.poll(() => rowNames(page)).toEqual(['beta', 'delta']);
  await expect(page.locator('select[name=stage]')).toHaveValue('1');
  await expect(title(page)).toHaveText('Filters (1)');
});

test('f toggles the panel, and is ignored while typing in a field', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.goto(`${ORIGIN}/desk`);
  await expect(page.locator('#desk-filters-body')).toBeHidden();
  await page.keyboard.press('f');
  await expect(page.locator('#desk-filters-body')).toBeVisible();
  await expect(page.locator('select[name=stage]')).toBeFocused();
  await page.locator('input[name=q]').focus();
  await page.keyboard.type('f');
  await expect(page.locator('input[name=q]')).toHaveValue('f');
  await expect(page.locator('#desk-filters-body')).toBeVisible();
});

test.describe('no script', () => {
  test.use({ javaScriptEnabled: false });
  test('the noscript Apply button submits the form as a plain GET', async ({ page }, testInfo) => {
    await setup(page, testInfo);
    await page.goto(`${ORIGIN}/desk?stage=1`);
    await page.selectOption('select[name=stage]', '2');
    await page.click('#apply');
    await expect(page).toHaveURL(/stage=2/);
    expect(await rowNames(page)).toEqual(['alphabet']);
  });
});

test('screenshots: panel closed and open', async ({ page }, testInfo) => {
  test.skip(!process.env.FILTERS_SHOTS || testInfo.project.name !== 'htmx-2.0.11', 'set FILTERS_SHOTS to write them');
  await setup(page, testInfo);
  await page.setViewportSize({ width: 800, height: 420 });
  await page.goto(`${ORIGIN}/desk`);
  await page.screenshot({ path: path.join(process.env.FILTERS_SHOTS, 'filters-closed.png') });
  await open(page);
  await page.selectOption('select[name=stage]', '0');
  await page.locator('input[name=q]').fill('alpha');
  await expect.poll(() => rowNames(page)).toEqual(['alpha', 'alphanumeric']);
  await page.screenshot({ path: path.join(process.env.FILTERS_SHOTS, 'filters-open.png') });
});
