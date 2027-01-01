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

// A trimmed saved height (oconeco-ui#339): the fixture's "saved" panel is a non-table panel with a 1500px
// inline height that a 700px window draws trimmed. The browser grip is emulated as in panel.spec.js
// (headless Chrome will not drive the native one): pointerdown on the corner, height follows, pointerup.
const trimmed = async (page, testInfo) => {
  await open(page, testInfo, { width: 1280, height: 700 });
  const st = await page.evaluate(() => { const b = document.getElementById('saved-body'); return { h: b.style.height, clamped: b.dataset.fitClamped, drawn: b.offsetHeight }; });
  expect(st.h).toBe('1500px');
  expect(st.clamped).toBe('1');
  expect(st.drawn).toBeLessThan(700);
  return st.drawn;
};
const grip = (page, dy) => page.evaluate((delta) => {
  const b = document.getElementById('saved-body');
  const r = b.getBoundingClientRect();
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.right - 4, clientY: r.bottom - 4 }));
  const during = b.offsetHeight;                              // must not jump to the 1500px saved height
  if (delta) b.style.height = (r.height + delta) + 'px';
  document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  const d = b.dataset;
  return { during, after: b.offsetHeight, height: b.style.height, maxHeight: b.style.maxHeight, clamped: d.fitClamped, saved: d.fitSaved, user: d.fitUser };
}, dy);

test('pressing and releasing the grip on a trimmed saved panel saves nothing and keeps it trimmed', async ({ page }, testInfo) => {
  const drawn = await trimmed(page, testInfo);
  const r = await grip(page, 0);
  expect(r.during).toBe(drawn);                               // pinned at the drawn height on press, no jump
  expect(r.after).toBe(drawn);
  expect(r.height).toBe('1500px');                            // the saved height is back
  expect(r.clamped).toBe('1');                                // and so is the trim
  expect(r.maxHeight).not.toBe('');
  expect(r.saved).toBe('1500px');
  await page.waitForTimeout(300);
  expect(await saves(page)).toEqual([]);
});

test('a real grip drag on a trimmed saved panel saves the dragged height and drops the trim', async ({ page }, testInfo) => {
  const drawn = await trimmed(page, testInfo);
  const r = await grip(page, -120);
  expect(r.during).toBe(drawn);
  expect(Math.abs(r.after - (drawn - 120))).toBeLessThanOrEqual(2);   // the emulation sets an offset height on a content-box body
  expect(r.clamped).toBeUndefined();
  expect(r.saved).toBeUndefined();
  expect(r.user).toBe('1');
  expect(r.maxHeight).toBe('');
  await expect.poll(() => saves(page)).toEqual([{ panelId: 'saved', heightPx: r.after }]);
});

test('a key that asks for taller on a trimmed panel does nothing; a key that asks for shorter saves', async ({ page }, testInfo) => {
  const drawn = await trimmed(page, testInfo);
  // Shift+ArrowDown on the chevron
  await page.locator('#saved [data-panel-toggle]').focus();
  await page.keyboard.press('Shift+ArrowDown');
  await page.waitForTimeout(400);
  expect(await saves(page)).toEqual([]);
  expect(await bodyH(page, 'saved')).toBe(drawn);
  expect(await page.evaluate(() => document.getElementById('saved-body').dataset.fitClamped)).toBe('1');
  // ArrowUp on the chevron still saves what the viewer chose
  await page.keyboard.press('Shift+ArrowUp');
  await expect.poll(async () => (await saves(page)).length).toBe(1);
  expect((await saves(page))[0].panelId).toBe('saved');
  expect((await saves(page))[0].heightPx).toBeLessThan(drawn);
});

test('ArrowDown on the handle of a trimmed primary table does nothing; ArrowUp saves', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { document.getElementById('primary-body').style.height = '900px'; });
  });
  await open(page, testInfo, { width: 1280, height: 700 });
  const drawn = await bodyH(page, 'primary');
  expect(drawn).toBeLessThan(900);
  const h = handle(page, 'primary');
  await h.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await page.waitForTimeout(400);
  expect(await saves(page)).toEqual([]);
  expect(await bodyH(page, 'primary')).toBe(drawn);
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => (await saves(page)).length).toBe(1);
  expect((await saves(page))[0].heightPx).toBeLessThan(drawn);
});

// Dragging the table's own bar while the saved height is trimmed (oconeco-ui#339): a downward move has
// nowhere to go and must not turn the trimmed drawn height into a saved one.
const trimmedPrimary = async (page, testInfo) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { document.getElementById('primary-body').style.height = '900px'; });
  });
  await open(page, testInfo, { width: 1280, height: 700 });
  const drawn = await bodyH(page, 'primary');
  expect(drawn).toBeLessThan(900);
  const box = await handle(page, 'primary').boundingBox();
  return { drawn, x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const primaryState = (page) => page.evaluate(() => {
  const b = document.getElementById('primary-body');
  return { height: b.style.height, clamped: b.dataset.fitClamped, saved: b.dataset.fitSaved, user: b.dataset.fitUser };
});

test('dragging the bar of a trimmed table down does nothing and saves nothing', async ({ page }, testInfo) => {
  const t = await trimmedPrimary(page, testInfo);
  await page.mouse.move(t.x, t.y);
  await page.mouse.down();
  await page.mouse.move(t.x, t.y + 60, { steps: 5 });
  expect(await bodyH(page, 'primary')).toBe(t.drawn);
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await saves(page)).toEqual([]);
  expect(await bodyH(page, 'primary')).toBe(t.drawn);
  expect(await primaryState(page)).toEqual({ height: '900px', clamped: '1', saved: '900px', user: '1' });
});

test('dragging a trimmed bar up and back to the start restores the saved height and saves nothing', async ({ page }, testInfo) => {
  const t = await trimmedPrimary(page, testInfo);
  await page.mouse.move(t.x, t.y);
  await page.mouse.down();
  await page.mouse.move(t.x, t.y - 80, { steps: 5 });
  expect(await bodyH(page, 'primary')).toBeLessThan(t.drawn);
  await page.mouse.move(t.x, t.y + 20, { steps: 8 });
  expect(await bodyH(page, 'primary')).toBe(t.drawn);
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await saves(page)).toEqual([]);
  expect(await primaryState(page)).toEqual({ height: '900px', clamped: '1', saved: '900px', user: '1' });
});

test('cancelling a drag of a trimmed bar gives back the saved height and trim; a later round trip sends the untrimmed number', async ({ page }, testInfo) => {
  const t = await trimmedPrimary(page, testInfo);
  await page.mouse.move(t.x, t.y);
  await page.mouse.down();
  await page.mouse.move(t.x, t.y - 80, { steps: 5 });
  expect(await bodyH(page, 'primary')).toBeLessThan(t.drawn);
  await page.evaluate(() => document.querySelector('#primary > [data-panel-handle]')
    .dispatchEvent(new PointerEvent('pointercancel', { bubbles: true })));
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await saves(page)).toEqual([]);
  expect(await bodyH(page, 'primary')).toBe(t.drawn);
  expect(await primaryState(page)).toEqual({ height: '900px', clamped: '1', saved: '900px', user: '1' });
  const h = handle(page, 'primary');
  await h.click();                                            // to the fitted height
  await expect.poll(() => saves(page)).toEqual([{ panelId: 'primary', clearHeight: true }]);
  await h.click();                                            // and back: the untrimmed number
  await expect.poll(async () => (await saves(page)).length).toBe(2);
  expect((await saves(page))[1]).toEqual({ panelId: 'primary', heightPx: 900 });
});

test('a real upward drag of a trimmed bar saves the height the viewer chose', async ({ page }, testInfo) => {
  const t = await trimmedPrimary(page, testInfo);
  await page.mouse.move(t.x, t.y);
  await page.mouse.down();
  await page.mouse.move(t.x, t.y - 80, { steps: 5 });
  await page.mouse.up();
  const after = await bodyH(page, 'primary');
  expect(after).toBeLessThan(t.drawn);
  await expect.poll(async () => (await saves(page)).length).toBe(1);
  expect(await saves(page)).toEqual([{ panelId: 'primary', heightPx: after }]);
  expect((await primaryState(page)).clamped).toBeUndefined();
});
