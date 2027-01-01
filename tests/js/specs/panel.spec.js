const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

// Loads the fixture and records every PUT panel.js sends instead of sending it.
async function setup(page, testInfo) {
  await page.goto(fixtureUrl('panel.html', testInfo));
  await page.evaluate(() => {
    window.__saves = [];
    window.fetch = (url, opts) => { window.__saves.push({ url, method: opts.method, body: JSON.parse(opts.body) }); return Promise.resolve({}); };
  });
  return { saves: () => page.evaluate(() => window.__saves) };
}

test('toggle collapses and reopens the body and saves each change', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.click('#t1');
  await expect(page.locator('#p1-body')).toBeHidden();
  await expect(page.locator('#t1')).toHaveAttribute('aria-expanded', 'false');
  await page.click('#t1');
  await expect(page.locator('#p1-body')).toBeVisible();
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'p1', open: false } },
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'p1', open: true } },
  ]);
});

test('keyboard: Enter and Space on the toggle work (native button)', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.focus('#t1');
  await page.keyboard.press('Enter');
  await expect(page.locator('#p1-body')).toBeHidden();
  await page.keyboard.press(' ');
  await expect(page.locator('#p1-body')).toBeVisible();
});

test('a resize drag saves the new height once, a plain click saves nothing', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.click('#p1-body');
  await page.evaluate(() => {
    const b = document.getElementById('p1-body');
    const r = b.getBoundingClientRect(); // the handle is the bottom-right corner
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.right - 4, clientY: r.bottom - 4 }));
    b.style.height = '240px';
    document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  });
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'p1', heightPx: 240 } },
  ]);
});

// A cancelled drag must give the height back even when the browser's own resize already changed it
// (style.height = '333px' is what the native resize handle writes), and never save (#335).
for (const start of ['', '200px']) {
  test(`pointercancel during a resize drag restores the height (started ${start || 'empty'}) and saves nothing (#335)`, async ({ page }, testInfo) => {
    const s = await setup(page, testInfo);
    const res = await page.evaluate((startHeight) => {
      const b = document.getElementById('p1-body');
      b.style.height = startHeight;
      const prior = { h: b.style.height, m: b.style.maxHeight };
      const r = b.getBoundingClientRect();
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.right - 4, clientY: r.bottom - 4 }));
      b.style.height = '333px'; // the browser's own resize
      document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }));
      // a later pointerup must not run the finished drag's handler
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      return { prior, after: { h: b.style.height, m: b.style.maxHeight } };
    }, start);
    expect(res.after).toEqual(res.prior);
    expect(await s.saves()).toEqual([]);
  });
}

test('a panel swapped in by htmx toggles too, and nothing is saved without the meta', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.evaluate(() => {
    document.querySelector('meta[name="oconeco-panel-prefs-url"]').remove();
    const t = document.getElementById('swap-target');
    t.innerHTML = '<section id="p2" data-panel><button type="button" id="t2" data-panel-toggle aria-expanded="true" aria-controls="p2-body">v</button><div id="p2-body" data-panel-body>two</div></section>';
    window.htmx.process(t);
  });
  await page.click('#t2');
  await expect(page.locator('#p2-body')).toBeHidden();
  expect(await s.saves()).toEqual([]);
});

// ---- oconeco-ui#181 -------------------------------------------------------------------------

test('a click on a plain part of the band folds and unfolds; buttons, fields, links and [data-no-fold] do not', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.click('#plain3');
  await expect(page.locator('#p3-body')).toBeHidden();
  await expect(page.locator('#t3')).toHaveAttribute('aria-expanded', 'false');
  await page.click('#band3', { position: { x: 600, y: 4 } }); // empty band space
  await expect(page.locator('#p3-body')).toBeVisible();
  await page.click('#search3');
  await page.click('#act3');
  await page.click('#nofold3');
  await page.evaluate(() => document.getElementById('link3').addEventListener('click', (e) => e.preventDefault()));
  await page.click('#link3');
  await expect(page.locator('#p3-body')).toBeVisible();
  await expect(page.locator('#t3')).toHaveAttribute('aria-expanded', 'true');
  expect(await s.saves()).toEqual([
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'p3', open: false } },
    { url: '/me/panel-prefs', method: 'PUT', body: { panelId: 'p3', open: true } },
  ]);
});

test('a click that ends a text selection in the band does not fold', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('plain3'));
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
    // What the browser sends when a drag-select ends: a click with the selection still in place.
    document.getElementById('plain3').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await expect(page.locator('#p3-body')).toBeVisible();
  await page.evaluate(() => window.getSelection().removeAllRanges());
  await page.click('#plain3');
  await expect(page.locator('#p3-body')).toBeHidden();
});

test('the band shows a hover card with the help, and a click inside the card does not fold', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await expect(page.locator('#p3-help')).toHaveAttribute('role', 'group');
  await page.locator('#p3-title').focus();
  await page.keyboard.press('i');
  await expect(page.locator('#p3-help')).toBeVisible();
  await page.locator('#help-text3').click();
  await expect(page.locator('#p3-body')).toBeVisible();
  await page.waitForTimeout(700);
  await expect(page.locator('#p3-help')).toBeVisible();
  await page.locator('#help-more3').focus();
  await expect(page.locator('#help-more3')).toBeFocused();
  await expect(page.locator('#p3-help')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#p3-help')).toBeHidden();
});

// Issue #382: the press on the card's text takes focus off the trigger; that must not count as the pointer leaving.
test('a click on the help card text keeps it open well past the close grace period', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.locator('#p3-title').focus();
  await page.keyboard.press('i');
  await expect(page.locator('#p3-help')).toBeVisible();
  await page.locator('#help-text3').click();
  await page.waitForTimeout(700);
  await expect(page.locator('#p3-help')).toBeVisible();
});

test('the help card closes once the pointer leaves it with focus elsewhere', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.locator('#p3-title').focus();
  await page.keyboard.press('i');
  await expect(page.locator('#p3-help')).toBeVisible();
  await page.locator('#help-text3').click();
  await page.waitForTimeout(400);
  await expect(page.locator('#p3-help')).toBeVisible();
  await page.mouse.move(2, 2);
  await expect(page.locator('#p3-help')).toBeHidden();
});

// Issue #382 follow-up: a trigger that keeps focus (after a click) must not pin the card when the pointer leaves.
test('a brief hover over a focused trigger does not open the card after the pointer leaves', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.locator('#p3-title').focus();
  const box = await page.locator('#p3-title').boundingBox();
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  await page.waitForTimeout(80);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(1200);
  await expect(page.locator('#p3-help')).toBeHidden();
});

test('a card opened by hover closes after the pointer leaves a focused trigger', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.locator('#p3-title').focus();
  const box = await page.locator('#p3-title').boundingBox();
  await page.mouse.move(box.x + 4, box.y + box.height / 2);
  await expect(page.locator('#p3-help')).toBeVisible();
  await page.mouse.move(2, 2);
  await page.waitForTimeout(900);
  await expect(page.locator('#p3-help')).toBeHidden();
});

test('opening with i, then tabbing to the card button keeps it open, and tabbing out closes it', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.locator('#p3-title').focus();
  await page.keyboard.press('i');
  await expect(page.locator('#p3-help')).toBeVisible();
  // The fixture's card sits after the band in DOM order, so a real Tab would not land on it; focus() is the same focusout/focusin pair.
  await page.locator('#help-more3').focus();
  await expect(page.locator('#help-more3')).toBeFocused();
  await page.waitForTimeout(700);
  await expect(page.locator('#p3-help')).toBeVisible();
  await page.locator('#search3').focus();
  await expect(page.locator('#p3-help')).toBeHidden();
});

test('resize moves the content: taller shows more rows with no gap, growth stops at the content, shorter scrolls under a sticky header', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  const body = page.locator('#p4-body');
  const scroll = page.locator('#scroll4');
  const visibleRows = () => page.evaluate(() => {
    const sc = document.getElementById('scroll4').getBoundingClientRect();
    return Array.from(document.querySelectorAll('#tbl4 tbody tr')).filter((tr) => tr.getBoundingClientRect().bottom <= sc.bottom + 1).length;
  });
  // Headless Chrome will not drive the native resize grip with synthetic mouse input, so this
  // emulates what the grip does: pointerdown on the corner, then the height follows the pointer
  // (the browser itself stops it at max-height, which panel.js sets to the content's height at
  // pointerdown), then pointerup.
  const drag = async (dy) => {
    await page.evaluate((delta) => {
      const b = document.getElementById('p4-body');
      const r = b.getBoundingClientRect();
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.right - 4, clientY: r.bottom - 4 }));
      b.style.height = Math.max(40, r.height + delta) + 'px';
      document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    }, dy);
  };
  const before = await visibleRows();
  expect(before).toBeLessThan(10);
  // The pager stays in view whatever the height.
  await expect(page.locator('#pager4')).toBeVisible();
  await drag(60);
  const taller = await visibleRows();
  expect(taller).toBeGreaterThan(before);
  // Far past the content: capped, every row is visible, no blank gap below the last row.
  await drag(900);
  expect(await visibleRows()).toBe(10);
  const m = await scroll.evaluate((el) => ({ client: el.clientHeight, scroll: el.scrollHeight }));
  expect(m.scroll - m.client).toBeLessThanOrEqual(1);
  const last = await page.locator('#tbl4 tbody tr').last().boundingBox();
  const sb = await scroll.boundingBox();
  expect(sb.y + sb.height - (last.y + last.height)).toBeLessThanOrEqual(2);
  // The saved height is the capped one, not the dragged one.
  const saved = (await s.saves()).filter((x) => x.body.heightPx);
  expect(saved.length).toBe(2);
  expect(saved[1].body.heightPx).toBeLessThan(900);
  // Shorter: the table scrolls, its header row stays at the top of the scroll box.
  await drag(-1000);
  const small = await body.boundingBox();
  expect(small.height).toBeLessThan(120);
  await scroll.evaluate((el) => { el.scrollTop = 80; });
  const th = await page.locator('#tbl4 thead th').boundingBox();
  const sb2 = await scroll.boundingBox();
  expect(Math.abs(th.y - sb2.y)).toBeLessThanOrEqual(2);
});

// About this card (oconeco-ui#423, UI-PNL-15): native popover from the button after the title.
test('About button: click opens the card under the button and the panel does not fold', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.click('#about-btn5');
  await expect(page.locator('#p5-about')).toBeVisible();
  await expect(page.locator('#p5-body')).toBeVisible();
  await expect(page.locator('#t5')).toHaveAttribute('aria-expanded', 'true');
  const b = await page.locator('#about-btn5').boundingBox();
  const c = await page.locator('#p5-about').boundingBox();
  expect(c.y).toBeGreaterThanOrEqual(b.y + b.height);
  expect(await s.saves()).toEqual([]);
  expect((await page.locator('#about-btn5').boundingBox()).width).toBeGreaterThanOrEqual(24);
  await expect(page.locator('#about-btn5')).toHaveAttribute('aria-label', 'About Five');
});

test('About button: Enter and Space open it, Esc closes it, focus stays on a real button', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.focus('#about-btn5');
  await page.keyboard.press('Enter');
  await expect(page.locator('#p5-about')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#p5-about')).toBeHidden();
  await page.focus('#about-btn5');
  await page.keyboard.press('Space');
  await expect(page.locator('#p5-about')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#p5-about')).toBeHidden();
  await expect(page.locator('#p5-body')).toBeVisible();
});

test('About button: an outside click closes it', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.click('#about-btn5');
  await expect(page.locator('#p5-about')).toBeVisible();
  await page.click('#outside5');
  await expect(page.locator('#p5-about')).toBeHidden();
  await expect(page.locator('#p5-body')).toBeVisible();
});

test('About button: the card follows its button when the page scrolls', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.evaluate(() => { document.body.style.minHeight = '3000px'; });
  await page.click('#about-btn5');
  await expect(page.locator('#p5-about')).toBeVisible();
  await page.evaluate(() => window.scrollBy(0, 5));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r())));
  const b = await page.locator('#about-btn5').boundingBox();
  const c = await page.locator('#p5-about').boundingBox();
  expect(Math.abs(c.y - (b.y + b.height + 4))).toBeLessThanOrEqual(1);
});

test('About button: it is never visible at an unplaced spot (hidden until placed)', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  // Record the card's state at beforetoggle (our listener is added after panel.js's, so the hook has run)
  // and at the start of the first toggle (window capture runs before panel.js's toggle handler places it).
  await page.evaluate(() => {
    const card = document.getElementById('p5-about');
    const snap = () => {
      const cs = getComputedStyle(card);
      return { v: cs.visibility, left: card.style.left, top: card.style.top };
    };
    window.__aboutSeen = {};
    document.addEventListener('beforetoggle', (e) => {
      if (e.target === card && e.newState === 'open') window.__aboutSeen.before = snap();
    }, true);
    window.addEventListener('toggle', (e) => {
      if (e.target === card && e.newState === 'open' && !window.__aboutSeen.toggle) window.__aboutSeen.toggle = snap();
    }, true);
  });
  await page.click('#about-btn5');
  await expect(page.locator('#p5-about')).toBeVisible();
  const seen = await page.evaluate(() => window.__aboutSeen);
  // hidden and unplaced while it opens
  expect(seen.before.v).toBe('hidden');
  expect(seen.before.left).toBe('');
  expect(seen.toggle.v).toBe('hidden');
  expect(seen.toggle.left).toBe('');
  // visible only after it is placed
  const after = await page.locator('#p5-about').evaluate((el) => ({ v: getComputedStyle(el).visibility, left: el.style.left, top: el.style.top }));
  expect(after.v).toBe('visible');
  expect(after.left).not.toBe('');
  expect(after.top).not.toBe('');
});

test('About button: it opens above the button when there is no room below', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.evaluate(() => {
    const h = window.innerHeight;
    const band = document.getElementById('band5');
    band.style.position = 'fixed';
    band.style.top = (h - 40) + 'px';
    band.style.left = '20px';
  });
  await page.click('#about-btn5');
  await expect(page.locator('#p5-about')).toBeVisible();
  const b = await page.locator('#about-btn5').boundingBox();
  const c = await page.locator('#p5-about').boundingBox();
  expect(c.y + c.height).toBeLessThanOrEqual(b.y);
  expect(c.y).toBeGreaterThanOrEqual(0);
});

test('About button: a click inside the open card keeps it open and does not fold the panel', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await page.click('#about-btn5');
  await expect(page.locator('#p5-about')).toBeVisible();
  await page.click('#p5-about p');
  await expect(page.locator('#p5-about')).toBeVisible();
  await expect(page.locator('#p5-body')).toBeVisible();
  await expect(page.locator('#t5')).toHaveAttribute('aria-expanded', 'true');
  expect(await s.saves()).toEqual([]);
});
