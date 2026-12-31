const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { fixtureUrl } = require('./helpers');

const ORIGIN = 'http://app.test';
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const FIXTURES = path.resolve(__dirname, '../fixtures');
const LIB_JS = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

// Loads the fixture at a large-screen width and records every PUT split.js sends instead of sending it.
async function setup(page, testInfo, width = 1280) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(fixtureUrl('split.html', testInfo));
  await page.evaluate(() => {
    window.__saves = [];
    window.fetch = (url, opts) => { window.__saves.push({ url, method: opts.method, body: JSON.parse(opts.body) }); return Promise.resolve({}); };
  });
  return { saves: () => page.evaluate(() => window.__saves) };
}

const startWidth = (page) => page.evaluate(() => document.getElementById('start').getBoundingClientRect().width);

test('the server-rendered width applies before any script runs', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  expect(await startWidth(page)).toBe(600);
});

test('dragging the handle moves the column, clamps, and saves once on release', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  const box = await page.locator('#handle').boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(450, box.y + 5, { steps: 4 });
  await page.mouse.move(400, box.y + 5, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '40');
  expect(await startWidth(page)).toBe(400);
  // Past the 30% floor: clamps.
  const box2 = await page.locator('#handle').boundingBox();
  await page.mouse.move(box2.x + 5, box2.y + 5);
  await page.mouse.down();
  await page.mouse.move(50, box2.y + 5, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '30');
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', widthPct: 40 } },
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', widthPct: 30 } },
  ]);
});

test('arrow keys step 2%, Home/End jump to the bounds, and the save is debounced to one', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.focus('#handle');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '64');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '62');
  await page.waitForTimeout(600);
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', widthPct: 62 } },
  ]);
  await page.keyboard.press('End');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '80');
  await page.keyboard.press('Home');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '30');
  expect(await startWidth(page)).toBe(300);
});

test('double-click resets to the default and saves it', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.dblclick('#handle');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '70');
  expect(await startWidth(page)).toBe(700);
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', widthPct: 70 } },
  ]);
});

test('below lg the keys do nothing and nothing is saved', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo, 800);
  await page.evaluate(() => document.getElementById('handle').focus());
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '60');
  await page.waitForTimeout(500);
  expect(await s.saves()).toEqual([]);
});

test('a splitter swapped in by htmx works too', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.evaluate(() => {
    const t = document.getElementById('swap-target');
    t.innerHTML = '<div id="row2" data-oc-split="cols2" data-oc-split-default="50" style="display:flex;width:1000px;--oc-split-start:50%">'
      + '<div data-oc-split-start style="flex:0 0 var(--oc-split-start)">a</div>'
      + '<div id="h2" data-oc-split-handle role="separator" tabindex="0" aria-valuenow="50" style="width:10px"></div><div style="flex:1">b</div></div>';
    window.htmx.process(t);
  });
  await page.focus('#h2');
  await page.keyboard.press('End');
  await expect(page.locator('#h2')).toHaveAttribute('aria-valuenow', '80');
  await page.waitForTimeout(600);
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols2', widthPct: 80 } },
  ]);
});

// ---- collapsing the right rail (oconeco-ui#338) ---------------------------------------------

const isOpen = (page) => page.locator('#row').getAttribute('data-oc-split-open');

for (const width of [1440, 1280]) {
  test(`at ${width}px the toggle collapses and restores the rail, saves open, and the main column fills the row`, async ({ page }, testInfo) => {
    const s = await setup(page, testInfo, width);
    const toggleBefore = await page.locator('#toggle').boundingBox();
    await page.click('#toggle');
    expect(await isOpen(page)).toBe('false');
    await expect(page.locator('#rest')).toBeHidden();
    expect(await startWidth(page)).toBeCloseTo(990, 0); // 1000px row minus the 10px handle
    await expect(page.locator('#toggle')).toHaveAttribute('aria-expanded', 'false');
    // Stationary: the same box open or closed.
    expect(await page.locator('#toggle').boundingBox()).toEqual(toggleBefore);
    await page.click('#toggle');
    expect(await isOpen(page)).toBe('true');
    expect(await startWidth(page)).toBe(600); // width survives the round trip
    expect(await s.saves()).toEqual([
      { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', open: false } },
      { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', open: true } },
    ]);
  });
}

test('Alt+Backslash toggles the rail, but not while typing', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.keyboard.press('Alt+Backslash');
  expect(await isOpen(page)).toBe('false');
  await page.keyboard.press('Alt+Backslash');
  expect(await isOpen(page)).toBe('true');
  await page.focus('#typing');
  await page.keyboard.press('Alt+Backslash');
  expect(await isOpen(page)).toBe('true');
  expect((await s.saves()).map((x) => x.body.open)).toEqual([false, true]);
});

test('Enter on the focused separator collapses and restores; arrows do nothing while collapsed', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.focus('#handle');
  await page.keyboard.press('Enter');
  expect(await isOpen(page)).toBe('false');
  await expect(page.locator('#handle')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '60');
  await page.keyboard.press('Enter');
  expect(await isOpen(page)).toBe('true');
});

test('while collapsed a click on the handle restores; open, a plain click does not collapse', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.click('#handle');
  expect(await isOpen(page)).toBe('true');
  await page.click('#toggle');
  expect(await isOpen(page)).toBe('false');
  await page.click('#handle');
  expect(await isOpen(page)).toBe('true');
});

test('a chevron click collapses an open rail', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.click('#chevb'); // second row's chevron: still drives the shared id
  expect(await isOpen(page)).toBe('false');
});

test('rows sharing a split id stay in step on width and open state', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.focus('#handle');
  await page.keyboard.press('End');
  await expect(page.locator('#handleb')).toHaveAttribute('aria-valuenow', '80');
  expect(await page.evaluate(() => document.getElementById('startb').getBoundingClientRect().width)).toBe(800);
  await page.keyboard.press('Enter');
  await expect(page.locator('#restb')).toBeHidden();
  expect(await page.locator('#rowb').getAttribute('data-oc-split-open')).toBe('false');
  await page.click('#handleb');
  await expect(page.locator('#rest')).toBeVisible();
  expect(await isOpen(page)).toBe('true');
});

test('every change fires oconeco:layout-change', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.evaluate(() => { window.__layout = []; document.addEventListener('oconeco:layout-change', (e) => window.__layout.push(e.detail)); });
  await page.click('#toggle');
  await page.focus('#handle');
  await page.click('#toggle');
  await page.focus('#handle');
  await page.keyboard.press('ArrowRight');
  const seen = await page.evaluate(() => window.__layout);
  expect(seen[0]).toMatchObject({ splitId: 'cols', open: false });
  expect(seen[1]).toMatchObject({ splitId: 'cols', open: true });
  expect(seen[seen.length - 1]).toMatchObject({ open: true, widthPct: 62 });
});

test('narrow (stacked) viewport: shortcut and handle do nothing and nothing is saved', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo, 800);
  await page.keyboard.press('Alt+Backslash');
  expect(await isOpen(page)).toBe('true');
  await page.evaluate(() => document.getElementById('handle').focus());
  await page.keyboard.press('Enter');
  expect(await isOpen(page)).toBe('true');
  expect(await s.saves()).toEqual([]);
});

// ---- fix round for PR #457 ------------------------------------------------------------------


// A double-click as the browser reports it: click, click, dblclick, all on the handle element. (Playwright's
// own dblclick() re-aims the second click at the old coordinates, which miss the handle once the rail reopens and it moves.)
const dblclickHandle = (page) => page.evaluate(() => {
  const h = document.getElementById('handle');
  for (const [type, detail] of [['click', 1], ['click', 2], ['dblclick', 2]]) {
    h.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, detail, button: 0 }));
  }
});

test('a double-click that begins on a collapsed handle only reopens: width stays 60, no widthPct save', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.click('#toggle'); // collapse
  await dblclickHandle(page);
  expect(await isOpen(page)).toBe('true');
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '60');
  expect(await startWidth(page)).toBe(600);
  const saves = await s.saves();
  expect(saves.filter((x) => 'widthPct' in x.body)).toEqual([]);
  expect(saves.map((x) => x.body.open)).toEqual([false, true]);
});

test('a later double-click on the open handle still resets the width', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.click('#toggle');
  await dblclickHandle(page);
  await page.waitForTimeout(1100);
  await dblclickHandle(page);
  await expect(page.locator('#handle')).toHaveAttribute('aria-valuenow', '70');
  expect((await s.saves()).filter((x) => 'widthPct' in x.body)).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'cols', widthPct: 70 } },
  ]);
});

test('no data-oc-split-open on the row: a reload takes the collapsed state from the handle, saving nothing', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(fixtureUrl('split-legacy.html', testInfo));
  await expect(page.locator('#row')).toHaveAttribute('data-oc-split-open', 'false');
  await expect(page.locator('#rest')).toBeHidden();
  await page.evaluate(() => { window.__saves = []; window.fetch = (u, o) => { window.__saves.push(o.body); return Promise.resolve({}); }; });
  await page.click('#handle'); // and it still toggles from there
  await expect(page.locator('#row')).toHaveAttribute('data-oc-split-open', 'true');
  expect(await page.evaluate(() => window.__saves)).toEqual([JSON.stringify({ panelId: 'cols', open: true })]);
});

test('no data-oc-split-open on the row: an htmx-swapped row takes the state from its handle, saving nothing', async ({ page }, testInfo) => {
  // Served from a stubbed origin, not file://: Firefox will not let a file:// page request /__frag, so the swap
  // would never happen there. Same approach as tabs.spec.js and table-pager.spec.js.
  const htmxDir = testInfo.project.metadata.htmxDir;
  const fragment = '<div id="row2" data-oc-split="cols2" data-oc-split-default="50" style="--oc-split-start:50%">'
    + '<div data-oc-split-start>a</div>'
    + '<div id="h2" data-oc-split-handle role="separator" tabindex="0" aria-valuenow="50" aria-expanded="false"></div><div id="rest2">b</div></div>';
  // Same script order load.js uses: htmx, tinykeys, keymap, then the widget.
  const pageHtml = fs.readFileSync(path.join(FIXTURES, 'split-legacy.html'), 'utf8').replace(/<script src="load\.js"[^>]*><\/script>/,
    '<script src="/htmx.js"></script><script src="/tinykeys.js"></script><script src="/keymap.js"></script><script src="/split.js"></script>');
  const assets = {
    '/htmx.js': fs.readFileSync(path.join(NODE_MODULES, htmxDir, 'dist/htmx.min.js')),
    '/tinykeys.js': fs.readFileSync(path.join(NODE_MODULES, 'tinykeys/dist/tinykeys.umd.js')),
    '/keymap.js': fs.readFileSync(path.join(LIB_JS, 'keymap.js')),
    '/split.js': fs.readFileSync(path.join(LIB_JS, 'split.js')),
  };
  await page.route(`${ORIGIN}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    if (assets[pathname]) return route.fulfill({ status: 200, contentType: 'text/javascript', body: assets[pathname] });
    if (pathname === '/__frag') return route.fulfill({ status: 200, contentType: 'text/html', body: fragment });
    return route.fulfill({ status: 200, contentType: 'text/html', body: pageHtml });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${ORIGIN}/`);
  await page.evaluate(() => { window.__saves = []; window.fetch = (u, o) => { window.__saves.push(o.body); return Promise.resolve({}); }; });
  // htmx initialises in its own timer after DOMContentLoaded; a request sent before that is refused.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  await page.evaluate(() => window.htmx.ajax('GET', '/__frag', { target: '#swap-target', swap: 'innerHTML' }));
  await expect(page.locator('#row2')).toHaveAttribute('data-oc-split-open', 'false');
  await expect(page.locator('#rest2')).toBeHidden();
  expect(await page.evaluate(() => window.__saves)).toEqual([]);
});

test('split.js loading before keymap.js still registers Alt+Backslash, exactly once', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    window.__regs = [];
    let km;
    Object.defineProperty(window, 'keymap', {
      configurable: true,
      get() { return km; },
      set(v) {
        km = v;
        if (v && v.register) { const r = v.register; v.register = function (b) { window.__regs.push(b && b.id); return r.apply(this, arguments); }; }
      },
    });
  });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(fixtureUrl('split-reversed.html', testInfo));
  await page.evaluate(() => { window.__saves = []; window.fetch = (u, o) => { window.__saves.push(o.body); return Promise.resolve({}); }; });
  await page.keyboard.press('Alt+Backslash');
  await expect(page.locator('#row')).toHaveAttribute('data-oc-split-open', 'false');
  expect((await page.evaluate(() => window.__regs)).filter((id) => id === 'split.rail')).toHaveLength(1);
  expect(await page.evaluate(() => window.__saves)).toEqual([JSON.stringify({ panelId: 'cols', open: false })]);
});

// ---- a handle wrapped in a page's own breakpoint element (oconeco-ui#460) -------------------

async function wrapped(page, testInfo, width, name = 'split-wrapped.html') {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(fixtureUrl(name, testInfo));
  await page.evaluate(() => {
    window.__saves = [];
    window.fetch = (url, opts) => { window.__saves.push(JSON.parse(opts.body)); return Promise.resolve({}); };
  });
}
const rowOpen = (page) => page.locator('#row').getAttribute('data-oc-split-open');

test('wrapped handle: chevron collapses, a click on the handle restores, and the handle stays visible', async ({ page }, testInfo) => {
  await wrapped(page, testInfo, 1600);
  await page.click('#chev');
  expect(await rowOpen(page)).toBe('false');
  await expect(page.locator('#rest')).toBeHidden();
  await expect(page.locator('#handle')).toBeVisible();
  await expect(page.locator('#handle')).toHaveAttribute('aria-expanded', 'false');
  await page.click('#handle');
  expect(await rowOpen(page)).toBe('true');
  await expect(page.locator('#rest')).toBeVisible();
  expect(await page.evaluate(() => window.__saves)).toEqual([{ panelId: 'cols', open: false }, { panelId: 'cols', open: true }]);
});

test('wrapped handle: Enter and Alt+Backslash collapse and restore', async ({ page }, testInfo) => {
  await wrapped(page, testInfo, 1600);
  await page.focus('#handle');
  await page.keyboard.press('Enter');
  expect(await rowOpen(page)).toBe('false');
  await expect(page.locator('#handle')).toBeVisible();
  await page.keyboard.press('Enter');
  expect(await rowOpen(page)).toBe('true');
  await page.keyboard.press('Alt+Backslash');
  expect(await rowOpen(page)).toBe('false');
  await expect(page.locator('#handle')).toBeVisible();
  await page.keyboard.press('Alt+Backslash');
  expect(await rowOpen(page)).toBe('true');
});

test('wrapped handle: at 1280px (stacked) nothing collapses', async ({ page }, testInfo) => {
  await wrapped(page, testInfo, 1280);
  await page.keyboard.press('Alt+Backslash');
  await expect(page.locator('#rest')).toBeVisible();
  expect(await page.evaluate(() => window.__saves)).toEqual([]);
});

test('wrapped handle: a saved collapse survives a reload at 1600px, and does not hide the rail at 1280px', async ({ page }, testInfo) => {
  await wrapped(page, testInfo, 1600, 'split-wrapped-saved.html');
  await expect(page.locator('#row')).toHaveAttribute('data-oc-split-open', 'false');
  await expect(page.locator('#rest')).toBeHidden();
  await expect(page.locator('#handle')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('#rest')).toBeVisible(); // stacked: the rail must not stay hidden with no handle
  await page.setViewportSize({ width: 1600, height: 800 });
  await expect(page.locator('#rest')).toBeHidden();
  await expect(page.locator('#handle')).toBeVisible();
});

// ---- the real frame.css, focus mode and partial swaps (oconeco-ui#460) -----------------------

const FOCUS = () => document.documentElement.classList.toggle('oc-frame-focus');

test('wrapped handle, real frame.css: focus mode hides it (not a nested split\'s handle), leaving brings it back, and a click while hidden changes nothing', async ({ page }, testInfo) => {
  await wrapped(page, testInfo, 1600, 'split-wrapped-frame.html');
  await expect(page.locator('#handle')).toBeVisible(); // collapsed rail: handle stays docked
  await expect(page.locator('#rest')).toBeHidden();
  await page.evaluate(FOCUS);
  await expect(page.locator('#handle')).toBeHidden();
  await expect(page.locator('#nhandle')).toBeVisible();
  await page.locator('#handle').dispatchEvent('click');
  expect(await rowOpen(page)).toBe('false');
  expect(await page.evaluate(() => window.__saves)).toEqual([]);
  await page.evaluate(FOCUS);
  await expect(page.locator('#handle')).toBeVisible();
});

test('wrapped handle, real frame.css: a resize during focus mode does not leave the stacked mark wrong', async ({ page }, testInfo) => {
  await wrapped(page, testInfo, 1600, 'split-wrapped-frame.html');
  await page.evaluate(FOCUS);
  await page.setViewportSize({ width: 1280, height: 800 }); // stacked: the wrapper is display:none
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(FOCUS);
  await expect(page.locator('#row')).toHaveAttribute('data-oc-split-stacked', '');
  await page.evaluate(FOCUS);
  await page.setViewportSize({ width: 1600, height: 800 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(FOCUS);
  await expect(page.locator('#row')).not.toHaveAttribute('data-oc-split-stacked', '');
  await expect(page.locator('#rest')).toBeHidden();
  await expect(page.locator('#handle')).toBeVisible();
});

test('wrapped handle: swapping in only the wrapper keeps the collapsed rail\'s handle visible and its aria-expanded matches the row', async ({ page }, testInfo) => {
  const fs = require('fs');
  const path = require('path');
  const ORIGIN = 'http://split.test';
  const root = path.join(__dirname, '..');
  const repo = path.join(root, '..', '..');
  const wrapperHtml = '<div id="wrap"><div id="handle" data-oc-split-handle role="separator" tabindex="0" aria-valuemin="30" aria-valuemax="80" aria-valuenow="60" aria-expanded="true"><span id="chev" data-oc-split-chevron>&gt;</span></div></div>';
  await page.route(`${ORIGIN}/**`, async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/__frag') return route.fulfill({ status: 200, contentType: 'text/html', body: wrapperHtml });
    const p = u.pathname.startsWith('/oconeco-ui-lib/') ? path.join(repo, u.pathname) : path.join(root, u.pathname);
    if (!fs.existsSync(p)) return route.fulfill({ status: 404, body: '' });
    const type = p.endsWith('.css') ? 'text/css' : p.endsWith('.html') ? 'text/html' : 'text/javascript';
    return route.fulfill({ status: 200, contentType: type, body: fs.readFileSync(p) });
  });
  await page.setViewportSize({ width: 1600, height: 800 });
  const htmxDir = testInfo.project.metadata.htmxDir;
  await page.goto(`${ORIGIN}/fixtures/split-wrapped-frame.html?htmx=${htmxDir}`);
  await expect(page.locator('#handle')).toBeVisible();
  await page.evaluate(() => new Promise((r) => setTimeout(r, 0)));
  await page.evaluate(() => window.htmx.ajax('GET', '/__frag', { target: '#wrap', swap: 'outerHTML' }));
  await expect(page.locator('#wrap')).toHaveAttribute('data-oc-split-keep', '');
  await expect(page.locator('#rest')).toBeHidden();
  await expect(page.locator('#handle')).toBeVisible();
  await expect(page.locator('#handle')).toHaveAttribute('aria-expanded', 'false'); // row is collapsed; server said true
});
