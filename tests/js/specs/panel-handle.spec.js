const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// oconeco-ui#339: natural height for small panels, a bottom separator handle on the primary table,
// Shift+Arrow on the chevron for other scrolling panels, viewport-trimmed saved heights and the
// clearHeight reset. The fixture is fit-viewport.html (primary table, long text, short text, ...).

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function open(page, testInfo, size = { width: 1280, height: 800 }) {
  await page.setViewportSize(size);
  await page.goto(fixtureUrl('fit-viewport.html', testInfo));
  await page.evaluate(() => {
    window.__saves = [];
    window.fetch = (u, o) => { window.__saves.push(JSON.parse(o.body)); return Promise.resolve({}); };
    const m = document.createElement('meta'); m.name = 'oconeco-panel-prefs-url'; m.content = '/p'; document.head.appendChild(m);
  });
  await settle(page);
}

const saves = (page) => page.evaluate(() => window.__saves);
const bodyH = (page, id) => page.evaluate((i) => document.getElementById(i + '-body').offsetHeight, id);
const handle = (page, id) => page.locator('#' + id + ' > [data-panel-handle]');

test('the primary table gets a 24px separator handle with its value wired; other panels get none', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const h = handle(page, 'primary');
  await expect(h).toHaveAttribute('role', 'separator');
  await expect(h).toHaveAttribute('tabindex', '0');
  await expect(h).toHaveAttribute('aria-controls', 'primary-body');
  expect((await h.boundingBox()).height).toBe(24);
  expect(Number(await h.getAttribute('aria-valuenow'))).toBe(await bodyH(page, 'primary'));
  await expect(handle(page, 'text')).toHaveCount(0);
  await expect(handle(page, 'second')).toHaveCount(0);
  // one scroller: the table scrolls, the card body does not
  const sc = await page.evaluate(() => {
    const b = document.getElementById('primary-body');
    return { body: b.scrollHeight > b.clientHeight + 1, grip: getComputedStyle(b).resize };
  });
  expect(sc.body).toBe(false);
  expect(sc.grip).toBe('none');
});

test('a short panel is natural height: nothing to scroll, no grip', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const r = await page.evaluate(() => {
    const b = document.getElementById('short-body');
    return { resize: getComputedStyle(b).resize, maxHeight: b.style.maxHeight, scrolls: b.scrollHeight > b.clientHeight };
  });
  // the cap stays on as max-height (a later growth scrolls at it); this content is well under it
  expect(r.resize).toBe('none');
  expect(r.scrolls).toBe(false);
  expect(parseFloat(r.maxHeight)).toBeGreaterThan(200);
});

test('ArrowUp / ArrowDown on the handle resize by 24px, update the value and save once settled', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const before = await bodyH(page, 'primary');
  const h = handle(page, 'primary');
  await h.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  expect(await bodyH(page, 'primary')).toBe(before - 48);
  expect(Number(await h.getAttribute('aria-valuenow'))).toBe(before - 48);
  await expect.poll(() => saves(page)).toEqual([{ panelId: 'primary', heightPx: before - 48 }]);
  await page.keyboard.press('ArrowDown');
  expect(await bodyH(page, 'primary')).toBe(before - 24);
});

test('a click toggles fitted and the last height; a double-click resets and sends clearHeight', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const fitted = await bodyH(page, 'primary');
  const h = handle(page, 'primary');
  await h.focus();
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await saves(page)).length).toBe(1);
  await h.click();
  await expect.poll(() => bodyH(page, 'primary')).toBe(fitted);              // back to fitted
  expect((await saves(page)).pop()).toEqual({ panelId: 'primary', clearHeight: true });
  await h.click();
  await expect.poll(() => bodyH(page, 'primary')).toBe(fitted - 24);         // and to the last height
  expect((await saves(page)).pop()).toEqual({ panelId: 'primary', heightPx: fitted - 24 });
  await h.dblclick();
  await expect.poll(() => bodyH(page, 'primary')).toBe(fitted);
  expect((await saves(page)).pop()).toEqual({ panelId: 'primary', clearHeight: true });
  expect(await page.evaluate(() => document.getElementById('primary-body').style.height)).toBe('');
});

test('dragging the handle resizes and saves the height once', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const fitted = await bodyH(page, 'primary');
  const box = await handle(page, 'primary').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 12 - 100, { steps: 5 });
  await page.mouse.up();
  expect(await bodyH(page, 'primary')).toBe(fitted - 100);
  expect(await saves(page)).toEqual([{ panelId: 'primary', heightPx: fitted - 100 }]);
});

test('Shift+ArrowDown / Shift+ArrowUp on the chevron resizes a long panel; a short one ignores it', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const before = await bodyH(page, 'text');
  await page.locator('#text [data-panel-toggle]').focus();
  await page.keyboard.press('Shift+ArrowUp');
  expect(await bodyH(page, 'text')).toBe(before - 48);
  await expect.poll(() => saves(page)).toEqual([{ panelId: 'text', heightPx: before - 48 }]);
  const short = await bodyH(page, 'short');
  await page.locator('#short [data-panel-toggle]').focus();
  await page.keyboard.press('Shift+ArrowUp');
  expect(await bodyH(page, 'short')).toBe(short);
});

test('Reset layout sends clearHeight for each panel that has a height and returns it to the fit', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => window.oconecoPanelResetLayout());
  await settle(page);
  expect(await saves(page)).toEqual([{ panelId: 'saved', clearHeight: true }]);
  expect(await page.evaluate(() => document.getElementById('saved-body').style.height)).toBe('');
  const b = await page.evaluate(() => document.getElementById('saved').offsetHeight);
  expect(b).toBeLessThanOrEqual(Math.floor(800 * 0.95) + 1);
});

test('trimming a saved height on a small window writes nothing to the server', async ({ page }, testInfo) => {
  await open(page, testInfo, { width: 1280, height: 800 });
  await page.setViewportSize({ width: 1280, height: 700 });
  await settle(page);
  await page.waitForTimeout(300);
  expect(await saves(page)).toEqual([]);
});

const fire = (page) => page.evaluate(() => { document.dispatchEvent(new CustomEvent('oconeco:layout-change')); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });

test('a natural panel whose content grows with no fit (a <details> opening) stops at the cap, and the next fit gives it the scrolling tier', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => {
    const rows = Array.from({ length: 120 }, (_, i) => '<p>Row ' + i + ' of hidden content.</p>').join('');
    document.querySelector('main').insertAdjacentHTML('beforeend',
      '<section id="grow" data-panel data-fit-viewport><div data-panel-band><button type="button" data-panel-toggle aria-expanded="true" aria-controls="grow-body">v</button><h2>Grows</h2></div>' +
      '<div id="grow-body" data-panel-body style="resize: vertical; overflow: auto"><p>Short.</p><details id="more"><summary>More</summary>' + rows + '</details></div></section>');
  });
  await fire(page);
  const nat = () => page.evaluate(() => { const b = document.getElementById('grow-body'); return { resize: getComputedStyle(b).resize, h: b.offsetHeight, scrolls: b.scrollHeight > b.clientHeight + 1, sec: document.getElementById('grow').offsetHeight }; });
  const before = await nat();
  expect(before.resize).toBe('none');
  expect(before.scrolls).toBe(false);
  await page.locator('#more > summary').click();            // no htmx load, no panel toggle: nothing refits
  const grown = await nat();
  expect(grown.scrolls).toBe(true);
  expect(grown.sec).toBeLessThanOrEqual(Math.floor(800 * 0.95) + 1);  // held at the window cap, not 120 rows tall
  await fire(page);                                           // the next fit
  const after = await nat();
  expect(after.resize).toBe('vertical');
  expect(after.scrolls).toBe(true);
  expect(await page.evaluate(() => document.getElementById('grow-body').dataset.fitNatural)).toBeUndefined();
});

test('two clicks on the handle save the untrimmed saved height even though a small window draws it trimmed', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { document.getElementById('primary-body').style.height = '900px'; });
  });
  await open(page, testInfo, { width: 1280, height: 700 });
  const drawn = await bodyH(page, 'primary');
  expect(drawn).toBeLessThan(900);                            // trimmed to the window
  const h = handle(page, 'primary');
  await h.click();                                            // back to the fitted height
  await expect.poll(() => saves(page)).toEqual([{ panelId: 'primary', clearHeight: true }]);
  await h.click();                                            // and back to the saved one
  await expect.poll(async () => (await saves(page)).length).toBe(2);
  expect((await saves(page))[1]).toEqual({ panelId: 'primary', heightPx: 900 });
  expect(await bodyH(page, 'primary')).toBe(drawn);           // still drawn trimmed
  await page.locator('#primary > [data-panel-handle]').click();   // a second round trip still saves the same number
  await expect.poll(async () => (await saves(page)).length).toBe(3);
  await page.locator('#primary > [data-panel-handle]').click();
  await expect.poll(async () => (await saves(page)).length).toBe(4);
  expect((await saves(page))[3]).toEqual({ panelId: 'primary', heightPx: 900 });
});

test('the handle minimum is the body real minimum: a min-height of 64px is what aria-valuemin says and what is saved', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => { document.getElementById('primary-body').style.minHeight = '64px'; });
  await fire(page);
  const h = handle(page, 'primary');
  await h.focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press('Shift+ArrowUp');   // far below any minimum
  const drawn = await bodyH(page, 'primary');
  expect(drawn).toBeGreaterThanOrEqual(64);
  expect(Number(await h.getAttribute('aria-valuemin'))).toBe(drawn);
  expect(Number(await h.getAttribute('aria-valuenow'))).toBe(drawn);
  await expect.poll(async () => (await saves(page)).pop()).toEqual({ panelId: 'primary', heightPx: drawn });
});

test('only one handle: folding the first table moves it to the next, unfolding moves it back; a new first table takes it', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const grip = (id) => page.evaluate((i) => getComputedStyle(document.getElementById(i + '-body')).resize, id);
  const visibleHandles = () => page.evaluate(() => Array.from(document.querySelectorAll('[data-panel-handle]')).filter((h) => h.getClientRects().length > 0).map((h) => h.parentElement.id));
  expect(await visibleHandles()).toEqual(['primary']);
  await page.locator('#primary [data-panel-toggle]').click();       // fold the first table
  await settle(page);
  expect(await visibleHandles()).toEqual(['second']);
  await expect(handle(page, 'primary')).toHaveCount(1);              // the folded one keeps its (hidden) handle
  await page.locator('#primary [data-panel-toggle]').click();       // unfold
  await settle(page);
  expect(await visibleHandles()).toEqual(['primary']);
  await expect(handle(page, 'second')).toHaveCount(0);
  expect(await grip('second')).toBe('vertical');                     // the browser grip is back
  // another table appears above the primary: it takes the handle, the old one gives it and its grip back
  await page.evaluate(() => {
    const clone = document.getElementById('second').outerHTML.replace(/id="second/g, 'id="newfirst').replace(/aria-controls="second/g, 'aria-controls="newfirst');
    document.getElementById('primary').insertAdjacentHTML('beforebegin', clone);
  });
  await fire(page);
  expect(await visibleHandles()).toEqual(['newfirst']);
  await expect(handle(page, 'primary')).toHaveCount(0);
  expect(await grip('primary')).toBe('vertical');
});
