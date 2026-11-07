// Headless Back-restore harness for the in-place table (issue #8).
// usage: node harness.js <htmx-version> [libJsDir]   (htmx file read from ./vendor/htmx-<v>.js)
// Mimics fand-app: htmx in <head>, table-expand.js / hover-card.js loaded `defer` INSIDE <main>.
const http = require('http');
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const HTMX_V = process.argv[2] || '1.9.10';
const LIB = process.argv[3] || path.resolve(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const VENDOR = process.env.HTMX_DIR || path.join(__dirname, '.cache'); // htmx-<version>.js, fetched by run.sh

function rowsHtml(p, lazy) {
  let out = '';
  for (let i = 1; i <= 3; i++) {
    const id = p * 10 + i;
    out += `<tr id="t-row-${id}" tabindex="-1" data-expanded="false"><td><button type="button" data-table-expand-toggle aria-expanded="false"><svg class="table-expand-chevron" width="8" height="8"></svg></button></td>
<td><a href="#r${id}" data-hover-card-trigger="hover-card-${id}">row ${id}</a><div id="hover-card-${id}" class="hidden" popover="auto">card ${id}</div></td><td class="pad">plain</td></tr>
<tr id="t-detail-row-${id}" class="hidden"><td colspan="3">${lazy ? `<div data-table-expand-content hx-get="/detail?id=${id}" hx-trigger="table-expand:load" hx-target="this"></div>` : `<div class="detail">detail ${id}</div>`}</td></tr>`;
  }
  return out;
}
function wrap(p, lazy) {
  const q = (n) => `/page?v=${HTMX_V}&lazy=${lazy ? 1 : 0}&p=${n}`;
  return `<div id="t-wrap"><table id="t" data-table-expand="kit" ${lazy ? 'data-table-expand-lazy="true"' : ''}><tbody>${rowsHtml(p, lazy)}</tbody></table>
<a data-pager="next" href="${q(p + 1)}" hx-get="${q(p + 1)}" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true">Next</a>
<a data-pager="prev" href="${q(p - 1)}" hx-get="${q(p - 1)}" hx-target="#t-wrap" hx-swap="outerHTML" hx-push-url="true">Prev</a></div>`;
}
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const h = req.headers;
  if (u.pathname === '/htmx.js') { res.setHeader('content-type', 'text/javascript'); return res.end(fs.readFileSync(`${VENDOR}/htmx-${HTMX_V}.js`)); }
  if (u.pathname.startsWith('/oconeco/js/')) { res.setHeader('content-type', 'text/javascript'); res.setHeader('cache-control', 'no-store'); return res.end(fs.readFileSync(path.join(LIB, path.basename(u.pathname)))); }
  if (u.pathname === '/detail') { res.setHeader('content-type', 'text/html'); return res.end(`<div id="answers-section">answers for ${u.searchParams.get('id')}</div>`); }
  if (u.pathname === '/page') {
    const p = parseInt(u.searchParams.get('p') || '1', 10);
    const lazy = u.searchParams.get('lazy') === '1';
    res.setHeader('content-type', 'text/html');
    res.setHeader('vary', 'HX-Request, HX-Boosted, HX-History-Restore-Request');
    const fragment = h['hx-request'] && !h['hx-boosted'] && !h['hx-history-restore-request'];
    if (fragment) return res.end(wrap(p, lazy));
    return res.end(`<!doctype html><html><head><title>p${p}</title><script src="/htmx.js"></script></head><body><nav>chrome</nav>
<main>${wrap(p, lazy)}
<script src="/oconeco/js/hover-card.js" defer></script>
<script src="/oconeco/js/table-expand.js" defer></script></main></body></html>`);
  }
  res.statusCode = 404; res.end('nope');
});

const visibleDetails = () => Array.from(document.querySelectorAll('tr[id^="t-detail-row-"]')).filter((r) => !r.classList.contains('hidden')).map((r) => r.id);
const expandedFlags = () => Array.from(document.querySelectorAll('tr[id^="t-row-"]')).filter((r) => r.dataset.expanded === 'true').map((r) => r.id);

async function scenario(browser, port, { lazy, cache, expandFirst, order }) {
  const label = `htmx ${HTMX_V} | ${cache} | ${lazy ? 'lazy' : 'eager'} | ${expandFirst ? 'row open before paging' : 'nothing open'} | after Back: ${order === 'open12' ? 'open row 12, then click 11' : 'click 11, then open 12'}`;
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // count registrations so we can tell whether the lib scripts re-ran
  await page.evaluateOnNewDocument(() => {
    window.__reg = { historyRestore: 0, docClick: 0 };
    const orig = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (t, l, o) {
      if (this === document && t === 'htmx:historyRestore') window.__reg.historyRestore++;
      if (this === document && t === 'click') window.__reg.docClick++;
      return orig.call(this, t, l, o);
    };
    window.__expandEvents = 0;
    document.addEventListener('table:expand', () => window.__expandEvents++, true);
  });
  const out = { label, steps: {} };
  await page.goto(`http://127.0.0.1:${port}/page?v=${HTMX_V}&lazy=${lazy ? 1 : 0}&p=1`, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 300));
  out.steps.regAfterLoad = await page.evaluate(() => ({ ...window.__reg }));
  if (expandFirst) {
    await page.click('#t-row-11 [data-table-expand-toggle]');
    await new Promise((r) => setTimeout(r, 300));
    out.steps.openedBefore = await page.evaluate(`(${visibleDetails})()`);
  }
  await page.click('a[data-pager="next"]');
  await page.waitForSelector('#t-row-21');
  await new Promise((r) => setTimeout(r, 300));
  out.steps.onPage2 = await page.evaluate(() => location.search);
  if (cache === 'miss') await page.evaluate(() => { localStorage.removeItem('htmx-history-cache'); sessionStorage.removeItem('htmx-history-cache'); });
  await page.evaluate(() => { window.__restored = new Promise((r) => document.body.addEventListener('htmx:historyRestore', (e) => r(JSON.stringify(e.detail && e.detail.cacheMiss || false)), { once: true })); history.back(); });
  out.steps.restoreCacheMiss = await page.evaluate(() => window.__restored);
  await page.waitForSelector('#t-row-11');
  await new Promise((r) => setTimeout(r, 500));
  out.steps.regAfterBack = await page.evaluate(() => ({ ...window.__reg }));
  out.steps.afterBack = await page.evaluate(`(function(){return {vis:(${visibleDetails})(), flags:(${expandedFlags})(), answers: document.querySelectorAll('#answers-section').length}})()`);

  if (order === 'open12') {
  // open row 12
  await page.click('#t-row-12 [data-table-expand-toggle]');
  await new Promise((r) => setTimeout(r, 300));
  out.steps.afterOpenRow12 = await page.evaluate(`(function(){return {vis:(${visibleDetails})(), flags:(${expandedFlags})(), answers: document.querySelectorAll('#answers-section').length}})()`);
  // click row 11 body (was open before paging when expandFirst)
  await page.evaluate(() => { window.__expandEvents = 0; });
  await page.click('#t-row-11 td.pad');
  await new Promise((r) => setTimeout(r, 300));
  out.steps.afterClickRow11 = await page.evaluate(`(function(){return {vis:(${visibleDetails})(), flags:(${expandedFlags})(), expandEvents: window.__expandEvents, answers: document.querySelectorAll('#answers-section').length}})()`);
  } else {
  // click row 11 body (was open before paging when expandFirst)
  await page.evaluate(() => { window.__expandEvents = 0; });
  await page.click('#t-row-11 td.pad');
  await new Promise((r) => setTimeout(r, 300));
  out.steps.afterClickRow11 = await page.evaluate(`(function(){return {vis:(${visibleDetails})(), flags:(${expandedFlags})(), expandEvents: window.__expandEvents, answers: document.querySelectorAll('#answers-section').length}})()`);
  // open row 12
  await page.click('#t-row-12 [data-table-expand-toggle]');
  await new Promise((r) => setTimeout(r, 300));
  out.steps.afterOpenRow12 = await page.evaluate(`(function(){return {vis:(${visibleDetails})(), flags:(${expandedFlags})(), answers: document.querySelectorAll('#answers-section').length}})()`);
  }
  // open+close on a fresh row: does one click toggle exactly once?
  await page.evaluate(() => { window.__expandEvents = 0; });
  await page.click('#t-row-13 [data-table-expand-toggle]');
  await new Promise((r) => setTimeout(r, 300));
  out.steps.afterOpenRow13 = await page.evaluate(`(function(){return {vis:(${visibleDetails})(), expandEvents: window.__expandEvents}})()`);
  // hover card
  await page.hover('#t-row-12 a[data-hover-card-trigger]');
  await new Promise((r) => setTimeout(r, 700));
  out.steps.hoverCardOpen = await page.evaluate(() => !document.getElementById('hover-card-12').classList.contains('hidden'));
  out.errors = errors;
  await ctx.close();
  return out;
}

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const only = process.env.ONLY ? JSON.parse(process.env.ONLY) : null;
  const results = [];
  for (const lazy of [false, true]) for (const cache of ['hit', 'miss']) for (const expandFirst of [false, true]) for (const order of ['click11', 'open12']) {
    if (!expandFirst && order === 'open12') continue;
    results.push(await scenario(browser, port, { lazy, cache, expandFirst, order }));
  }
  await browser.close();
  server.close();
  console.log(JSON.stringify(results, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
