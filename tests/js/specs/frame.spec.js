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

const WIDE = { width: 1400, height: 800 };
const WIDER = { width: 1900, height: 800 }; // main is ~1300px wide: over the cut
const NARROW = { width: 1100, height: 800 }; // main is ~520px wide: under the 1100 auto-focus cut

async function open(page, testInfo, saved, viewport = WIDE) {
  await page.setViewportSize(viewport);
  const q = saved ? '&saved=' + encodeURIComponent(JSON.stringify(saved)) : '';
  await page.goto(fixtureUrl('frame.html', testInfo) + q);
  return {
    saves: () => page.evaluate(() => window.__saves),
    cls: () => page.evaluate(() => document.documentElement.className),
  };
}

const width = (page, sel) => page.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().width));

test('the button collapses the menu to a 4rem icon rail and expands it again, saving each change', async ({ page }, testInfo) => {
  const s = await open(page, testInfo);
  expect(await width(page, '#menu')).toBe(256);
  await page.click('#collapse');
  expect(await width(page, '#menu')).toBe(64);
  await expect(page.locator('#collapse')).toHaveAttribute('aria-expanded', 'false');
  await page.click('#collapse');
  expect(await width(page, '#menu')).toBe(256);
  await expect(page.locator('#collapse')).toHaveAttribute('aria-expanded', 'true');
  expect(await s.saves()).toEqual([
    { panelId: 'frame.sidebar', open: false },
    { panelId: 'frame.sidebar', open: true },
  ]);
});

test('Ctrl+\\ collapses and expands the menu, also from inside a text field', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.focus('#field');
  await page.keyboard.press('Control+Backslash');
  expect(await width(page, '#menu')).toBe(64);
  await page.keyboard.press('Control+Backslash');
  expect(await width(page, '#menu')).toBe(256);
});

test('collapsed rail: labels leave the layout but stay readable, group children stay, a hover card names the item', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(page.locator('#i3')).toBeHidden(); // expanded: a closed group stays closed
  await page.click('#collapse');
  await expect(page.locator('#i3')).toBeVisible(); // collapsed: its children show as icons
  await expect(page.locator('#i1')).toBeVisible();
  await expect(page.locator('#i2')).toBeVisible();
  await expect(page.locator('#gt')).toBeHidden();
  const label = page.locator('#i1 [data-frame-label]');
  expect(await label.evaluate((e) => Math.round(e.getBoundingClientRect().width))).toBeLessThanOrEqual(1);
  await expect(page.locator('#i1')).toHaveAccessibleName('Alpha page');
  await page.hover('#i1');
  await expect(page.locator('#oc-frame-tip')).toBeVisible();
  await expect(page.locator('#oc-frame-tip')).toHaveText('Alpha page');
  expect(await page.locator('#i1').getAttribute('title')).toBeNull();
  await page.hover('#field');
  await expect(page.locator('#oc-frame-tip')).toBeHidden();
});

test('focus mode hides the menu and the details panel; a second press restores them', async ({ page }, testInfo) => {
  const s = await open(page, testInfo);
  await page.keyboard.press('Control+Shift+Backslash');
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#details')).toBeHidden();
  await expect(page.locator('#exit')).toBeVisible();
  await expect(page.locator('#focus')).toBeHidden();
  await page.keyboard.press('Control+Shift+Backslash');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#details')).toBeVisible();
  expect(await width(page, '#menu')).toBe(256);
  await expect(page.locator('#exit')).toBeHidden();
  expect(await s.saves()).toEqual([
    { panelId: 'frame.focus', open: true },
    { panelId: 'frame.focus', open: false },
  ]);
});

test('focus mode restores a menu that was already collapsed, and the menu key is quiet meanwhile', async ({ page }, testInfo) => {
  const s = await open(page, testInfo);
  await page.click('#collapse');
  await page.click('#focus');
  await expect(page.locator('#menu')).toBeHidden();
  await page.keyboard.press('Control+Backslash'); // nothing: the menu is not on screen
  await page.click('#exit');
  await expect(page.locator('#menu')).toBeVisible();
  expect(await width(page, '#menu')).toBe(64);
  expect((await s.saves()).filter((b) => b.panelId === 'frame.sidebar')).toEqual([{ panelId: 'frame.sidebar', open: false }]);
});

test('Esc does not leave focus mode', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.click('#focus');
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeHidden();
});

test('state survives a reload: the saved prefs, replayed by the server render, give the same frame', async ({ page }, testInfo) => {
  const s = await open(page, testInfo);
  await page.click('#collapse');
  await page.click('#focus');
  const saved = await s.saves();
  const again = await open(page, testInfo, saved);
  expect(await again.cls()).toContain('oc-frame-collapsed');
  expect(await again.cls()).toContain('oc-frame-focus');
  await expect(page.locator('#menu')).toBeHidden();
  await page.click('#exit');
  expect(await width(page, '#menu')).toBe(64); // still collapsed after leaving focus
});

test('below lg nothing collapses or hides: the drawer rule is unchanged', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, null, { width: 800, height: 800 });
  await expect(page.locator('#collapse')).toBeHidden();
  await expect(page.locator('#focus')).toBeHidden();
  await page.keyboard.press('Control+Backslash');
  await page.keyboard.press('Control+Shift+Backslash');
  expect(await s.cls()).toBe('');
  expect(await s.saves()).toEqual([]);
});

// ---- auto focus (drilling in) ---------------------------------------------------------------

test('drilling in on a narrow main area enters focus; exiting restores; leaving an auto entry stops auto entry from that list for the session', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, null, NARROW);
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeHidden();
  expect(await s.saves()).toEqual([
    { panelId: 'frame.focus', open: true },
    { panelId: 'frame.autoentered', open: true },
  ]);
  await page.click('#exit');
  await expect(page.locator('#menu')).toBeVisible();
  expect((await s.saves()).slice(2)).toEqual([
    { panelId: 'frame.focus', open: false },
    { panelId: 'frame.autoentered', open: false },
  ]);
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeVisible(); // not entered again on this page
});

test('a drill click that does not navigate this page never enters focus: modifier or middle click, new tab, download, other origin, already handled', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, null, NARROW);
  for (const modifier of ['Control', 'Meta', 'Shift', 'Alt']) {
    await page.click('#drill', { modifiers: [modifier] });
  }
  await page.click('#drill', { button: 'middle' });
  // Links that would leave this page: dispatch the click, then cancel the navigation AFTER frame.js
  // has seen it (this listener is added later, so it runs later and event.defaultPrevented is still false for frame.js).
  await page.evaluate(() => {
    document.addEventListener('click', (e) => e.preventDefault());
    for (const id of ['blank', 'dl', 'far']) {
      document.getElementById(id).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    }
  });
  await page.click('#pre');
  await expect(page.locator('#menu')).toBeVisible();
  expect(await s.cls()).toBe('');
  expect(await s.saves()).toEqual([]);
  await page.click('#drill'); // a plain click still enters
  await expect(page.locator('#menu')).toBeHidden();
});

test('only a full-page drill enters auto focus: an htmx drill link (hx-get, click handled in place) never does (oconeco-ui#223)', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, null, NARROW);
  // htmx intercepts the click on the element itself and calls preventDefault, then swaps a fragment in.
  await page.evaluate(() => {
    const a = document.createElement('a');
    a.id = 'hx';
    a.href = '#detail';
    a.setAttribute('hx-get', '/detail');
    a.setAttribute('data-frame-focus-on', 'drill');
    a.textContent = 'htmx drill';
    a.addEventListener('click', (e) => e.preventDefault());
    document.getElementById('main').appendChild(a);
  });
  await page.click('#hx');
  await expect(page.locator('#menu')).toBeVisible();
  expect(await s.cls()).toBe('');
  expect(await s.saves()).toEqual([]);
  await page.click('#drill'); // a full-page drill on the same page still enters
  await expect(page.locator('#menu')).toBeHidden();
});

test('drilling in on a wide screen stays manual', async ({ page }, testInfo) => {
  await open(page, testInfo, null, WIDER);
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeVisible();
});

test('auto focus switched off: drilling in never changes the frame, and the switch is saved', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, null, NARROW);
  await page.click('#focus');
  await page.uncheck('#auto');
  await page.click('#exit');
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeVisible();
  expect((await s.saves()).filter((b) => b.panelId === 'frame.autofocus')).toEqual([{ panelId: 'frame.autofocus', open: false }]);
});

test('every frame save is sent with keepalive, so a click that navigates away cannot cancel it', async ({ page }, testInfo) => {
  await open(page, testInfo, null, NARROW);
  await page.click('#collapse'); // frame.sidebar
  await page.click('#collapse');
  await page.click('#focus'); // frame.focus
  await page.uncheck('#auto'); // frame.autofocus (the switch is shown only in focus mode)
  await page.click('#exit'); // frame.focus
  await page.click('#drill'); // auto entry is switched off: no save, and no throw
  const flags = await page.evaluate(() => window.__keepalive);
  expect(flags.length).toBe(5);
  expect(flags.every((f) => f === true)).toBe(true);
});

test('a drill click that loads a new page: focus is still on there, and leaving it still stops auto entry', async ({ page }, testInfo) => {
  await open(page, testInfo, null, NARROW);
  await page.click('#next'); // enters focus, saves, and navigates to the next page in one click
  await page.waitForURL(/page=2/);
  expect(await page.evaluate(() => document.documentElement.className)).toBe('oc-frame-focus oc-frame-auto');
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#exit')).toBeVisible();
  await page.click('#exit'); // the auto exit, on the page the click loaded
  await expect(page.locator('#menu')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.className)).toBe('');
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeVisible(); // auto entry is off after leaving an auto entry
  // and the clear was saved: a third page load does not resurrect the auto flag
  await page.goto(page.url());
  expect(await page.evaluate(() => document.documentElement.className)).toBe('');
});

test('a manual focus entry is not an auto entry, also after a page load', async ({ page }, testInfo) => {
  await open(page, testInfo, null, NARROW);
  await page.click('#focus');
  await page.goto(page.url());
  expect(await page.evaluate(() => document.documentElement.className)).toBe('oc-frame-focus');
  await page.click('#exit');
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeHidden(); // leaving a manual entry never suppressed auto focus
});

test('leaving auto focus on the detail page stops auto entry for drills from the list in this session, until focus is turned on by hand', async ({ page }, testInfo) => {
  await open(page, testInfo, null, NARROW);
  const listUrl = page.url();
  await page.click('#next'); // list -> detail: auto focus enters
  await page.waitForURL(/page=2/);
  await expect(page.locator('#menu')).toBeHidden();
  await page.click('#exit'); // leave focus on the detail page
  await expect(page.locator('#menu')).toBeVisible();
  await page.goto(listUrl); // back to the list (a real load: the server stand-in replays the saves)
  expect(await page.evaluate(() => document.documentElement.className)).toBe('');
  await page.click('#drill'); // a drill into a different row
  await expect(page.locator('#menu')).toBeVisible(); // focus stays off
  await page.click('#next');
  await page.waitForURL(/page=2/);
  await expect(page.locator('#menu')).toBeVisible();
  // turning focus on by hand re-arms auto entry
  await page.click('#focus');
  await page.click('#exit');
  expect(await page.evaluate(() => document.documentElement.className)).toBe('');
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeHidden();
});

test('leaving auto focus is per browser session: nothing is saved, the switch stays On, and a fresh session drilling from the same list enters auto focus again', async ({ page, browser }, testInfo) => {
  const s = await open(page, testInfo, null, NARROW);
  const listUrl = page.url();
  await page.click('#drill'); // auto entry
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#auto')).toBeChecked(); // the switch is shown only in focus mode
  await page.click('#exit'); // leave the auto entry: suppress this list for this session
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeVisible(); // suppressed in this session
  // Only frame.focus and frame.autoentered were ever saved: the suppression is not a saved pref, so it
  // cannot turn auto focus off across sessions or devices, and the saved switch was never touched.
  const ids = new Set((await s.saves()).map((b) => b.panelId));
  expect([...ids].sort()).toEqual(['frame.autoentered', 'frame.focus']);
  await page.click('#focus');
  await expect(page.locator('#auto')).toBeChecked(); // still On
  // A fresh browser context is a new session (empty sessionStorage): the same list enters again.
  const fresh = await browser.newContext({ viewport: NARROW });
  try {
    const p2 = await fresh.newPage();
    await p2.goto(listUrl);
    await p2.click('#drill');
    await expect(p2.locator('#menu')).toBeHidden();
  } finally {
    await fresh.close();
  }
});

test('Back to a list restored from the back/forward cache re-syncs: leaving focus on the detail page is not undone by the stale list', async ({ page }, testInfo) => {
  await open(page, testInfo, null, NARROW);
  await page.click('#next'); // list -> detail: auto focus enters
  await page.waitForURL(/page=2/);
  await page.click('#exit'); // leave focus on the detail page
  await page.goBack();
  await page.waitForURL((u) => !/page=2/.test(u.href));
  expect(await page.evaluate(() => document.documentElement.className)).toBe('');
  await expect(page.locator('#menu')).toBeVisible();
  // Playwright keeps bfcache off, so play the cache's part: the page as it was left (auto focus on),
  // then the pageshow the browser fires on a restore.
  const restore = (persisted) => page.evaluate((p) => {
    document.documentElement.className = 'oc-frame-focus oc-frame-auto';
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: p }));
    return document.documentElement.className;
  }, persisted);
  expect(await restore(false)).toBe('oc-frame-focus oc-frame-auto'); // an ordinary load changes nothing
  expect(await restore(true)).toBe('');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#exit')).toBeHidden();
  await page.click('#drill'); // suppression still holds for this list
  await expect(page.locator('#menu')).toBeVisible();
});

test('a persisted pageshow restores a collapsed menu and focus that a later page saved, and drops a stale auto flag', async ({ page }, testInfo) => {
  await open(page, testInfo, null, NARROW);
  await page.click('#collapse');
  await page.click('#focus'); // manual focus, menu collapsed: mirror {sidebar:false, focus:true}
  const cls = await page.evaluate(() => {
    document.documentElement.className = 'oc-frame-focus oc-frame-auto'; // stale: left as an auto entry
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    return document.documentElement.className;
  });
  expect(cls.split(' ').sort()).toEqual(['oc-frame-collapsed', 'oc-frame-focus']);
  await page.click('#exit');
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeHidden(); // not an auto entry: leaving it never suppressed
});
