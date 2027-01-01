// Back/Forward after a panel height was set (oconeco-ui#339). htmx's history restore puts the saved markup
// back: the bottom handle is in it but its listeners are not. panel.js must rebind, and a height that was in
// the restored markup must still count as the viewer's. Served from a fake http origin (history restore needs
// a real origin, not file://), like back-restore.spec.js.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const read = (p) => fs.readFileSync(p);

const rows = Array.from({ length: 200 }, (_, i) => `<tr><td>row ${i}</td><td>value ${i}</td></tr>`).join('');
const pageHtml = (n) => `<!doctype html><html><head><title>p${n}</title><script src="/htmx.js"></script>
<style>body{margin:0;font:14px/20px sans-serif}[hidden]{display:none!important}
section[data-panel]{border:1px solid #888}[data-panel-body]{display:flex;flex-direction:column;border-top:1px solid #888}
[data-panel-body]>[data-fill]{display:flex;flex-direction:column;flex:1;min-height:0}
.flex-1{flex:1}.min-h-0{min-height:0}.overflow-y-auto{overflow-y:auto}td,th{height:24px;padding:0 8px;box-sizing:border-box}</style></head>
<body><main><a id="next" href="/page?n=${n + 1}" hx-get="/page?n=${n + 1}" hx-target="#content" hx-select="#content" hx-swap="outerHTML" hx-push-url="true">Next</a>
<div id="content"><section id="t" data-panel data-fit-viewport>
<div data-panel-band><button type="button" data-panel-toggle aria-expanded="true" aria-controls="t-body">v</button><h2>Table ${n}</h2></div>
<div id="t-body" data-panel-body style="resize: vertical; overflow: auto"><div data-fill><div class="overflow-y-auto flex-1 min-h-0" data-oc-scroll><table><tbody>${rows}</tbody></table></div></div></div></section></div>
<script src="/oconeco/js/panel.js"></script></main></body></html>`;

async function serve(page, htmxDir) {
  const htmxJs = read(path.join(NODE_MODULES, htmxDir, 'dist/htmx.js'));
  await page.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    const ok = (body, type) => route.fulfill({ status: 200, contentType: type, body, headers: { 'cache-control': 'no-store' } });
    if (u.pathname === '/htmx.js') return ok(htmxJs, 'text/javascript');
    if (u.pathname.startsWith('/oconeco/js/')) return ok(read(path.join(LIB, path.basename(u.pathname))), 'text/javascript');
    if (u.pathname === '/page') return ok(pageHtml(parseInt(u.searchParams.get('n') || '1', 10)), 'text/html');
    return route.fulfill({ status: 404, body: 'nope' });
  });
}

const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const bodyH = (page) => page.evaluate(() => document.getElementById('t-body').offsetHeight);

async function backFromPage2(page, testInfo) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1280, height: 800 });
  await serve(page, testInfo.project.metadata.htmxDir);
  await page.goto(`${ORIGIN}/page?n=1`);
  await page.evaluate(() => {
    window.__saves = [];
    window.fetch = (u, o) => { window.__saves.push(JSON.parse(o.body)); return Promise.resolve({}); };
    const m = document.createElement('meta'); m.name = 'oconeco-panel-prefs-url'; m.content = '/p'; document.head.appendChild(m);
  });
  await settle(page);
  return errors;
}

async function goBack(page) {
  await page.click('#next');
  await expect(page.locator('h2')).toHaveText('Table 2');
  await settle(page);
  const restored = page.evaluate(() => new Promise((resolve) => {
    document.body.addEventListener('htmx:historyRestore', () => resolve(true), { once: true });
    history.back();
  }));
  expect(await restored).toBe(true);
  await expect(page.locator('h2')).toHaveText('Table 1');
  await settle(page);
  await page.waitForTimeout(100);
}

test('after Back the restored handle answers the arrow keys and a drag', async ({ page }, testInfo) => {
  const errors = await backFromPage2(page, testInfo);
  const fitted = await bodyH(page);
  await goBack(page);
  expect(await bodyH(page)).toBe(fitted);
  await expect(page.locator('#t > [data-panel-handle]')).toHaveCount(1);
  const h = page.locator('#t > [data-panel-handle]');
  await h.focus();
  await page.keyboard.press('ArrowUp');
  expect(await bodyH(page)).toBe(fitted - 24);                     // a dead handle would not move
  await expect.poll(() => page.evaluate(() => window.__saves)).toEqual([{ panelId: 't', heightPx: fitted - 24 }]);
  const box = await h.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 12 - 60, { steps: 5 });
  await page.mouse.up();
  expect(await bodyH(page)).toBe(fitted - 24 - 60);
  expect(errors).toEqual([]);
});

test('a height set before leaving is still the viewer\'s after Back: it survives a refit and the handle still works', async ({ page }, testInfo) => {
  const errors = await backFromPage2(page, testInfo);
  const fitted = await bodyH(page);
  await page.locator('#t > [data-panel-handle]').focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  expect(await bodyH(page)).toBe(fitted - 48);
  await goBack(page);
  expect(await bodyH(page)).toBe(fitted - 48);
  // a refit (window resize settles) must not replace the viewer's height with the automatic one
  await page.setViewportSize({ width: 1280, height: 790 });
  await settle(page);
  await page.waitForTimeout(300);
  await settle(page);
  expect(await bodyH(page)).toBe(fitted - 48);
  await page.evaluate(() => { window.__saves = []; });
  await page.locator('#t > [data-panel-handle]').dblclick();       // reset goes back to the fit: proves the handle is live and the height was flagged as the viewer's
  await expect.poll(() => page.evaluate(() => window.__saves)).toEqual([{ panelId: 't', clearHeight: true }]);
  expect(await bodyH(page)).toBeGreaterThan(fitted - 48);
  expect(errors).toEqual([]);
});
