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
const WIDER = { width: 1900, height: 800 }; // main is ~1320px wide: over the 1100 narrow cut
const NARROW = { width: 1100, height: 800 }; // main is ~520px wide: under the 1100 auto-focus cut

// Saved "Auto: narrow" preference; with nothing saved auto focus is off (oconeco-ui#341).
const NARROW_PREF = [{ panelId: 'frame.autofocus', open: true }];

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
  await expect(page.locator('#i3')).toBeHidden();
  await page.click('#collapse');
  await expect(page.locator('#i3')).toBeVisible();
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

test('focus mode hides the menu and the details panel without saving sticky focus; a second press restores them', async ({ page }, testInfo) => {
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
  // Focus mode is per-page (load full view): toggling focus never writes sticky frame.focus to the server.
  expect(await s.saves()).toEqual([]);
});

test('focus mode restores a menu that was already collapsed, and the menu key is quiet meanwhile', async ({ page }, testInfo) => {
  const s = await open(page, testInfo);
  await page.click('#collapse');
  await page.click('#focus');
  await expect(page.locator('#menu')).toBeHidden();
  await page.keyboard.press('Control+Backslash');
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

test('sidebar collapse survives reload while pages always load in full view', async ({ page }, testInfo) => {
  const s = await open(page, testInfo);
  await page.click('#collapse');
  await page.click('#focus');
  const saved = await s.saves();
  const again = await open(page, testInfo, saved);
  expect(await again.cls()).toBe('oc-frame-collapsed');
  await expect(page.locator('#menu')).toBeVisible();
  expect(await width(page, '#menu')).toBe(64);
  await expect(page.locator('#details')).toBeVisible();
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

// ---- split & grid right-rail expansion + data-focus-collapse --------------------------------

test('focus mode hides oconeco/split handle and expands split + CSS grid main columns to full width', async ({ page }, testInfo) => {
  await open(page, testInfo, null, WIDE);
  const rowW = await width(page, '#split-demo');
  const beforeSplit = await width(page, '#split-start');
  const beforeGrid = await width(page, '#grid-main');
  expect(beforeSplit).toBeLessThan(rowW - 100);
  expect(beforeGrid).toBeLessThan(rowW - 100);
  await expect(page.locator('#split-handle')).toBeVisible();

  await page.click('#focus');
  await expect(page.locator('#split-rail')).toBeHidden();
  await expect(page.locator('#split-handle')).toBeHidden();
  await expect(page.locator('#grid-rail')).toBeHidden();
  const focusRowW = await width(page, '#split-demo');
  expect(await width(page, '#split-start')).toBeGreaterThanOrEqual(focusRowW - 2);
  expect(await width(page, '#grid-main')).toBeGreaterThanOrEqual(focusRowW - 2);

  await page.click('#exit');
  await expect(page.locator('#split-handle')).toBeVisible();
  await expect(page.locator('#split-rail')).toBeVisible();
  await expect(page.locator('#grid-rail')).toBeVisible();
  expect(await width(page, '#split-start')).toBe(beforeSplit);
  expect(await width(page, '#grid-main')).toBe(beforeGrid);
});

test('a collapsed split rail stays collapsed through focus mode, and focus mode never saves split open state (oconeco-ui#338)', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, null, WIDE);
  await page.evaluate(() => document.getElementById('split-demo').setAttribute('data-oc-split-open', 'false'));
  await expect(page.locator('#split-rail')).toBeHidden();
  const rowW = await width(page, '#split-demo');
  expect(await width(page, '#split-start')).toBeGreaterThanOrEqual(rowW - 20); // minus the handle and one gap
  await page.click('#focus');
  await page.click('#exit');
  await expect(page.locator('#split-rail')).toBeHidden(); // still collapsed: focus never reopened it
  expect(await page.locator('#split-demo').getAttribute('data-oc-split-open')).toBe('false');
  expect((await s.saves()).filter((b) => b.panelId === 'demo-cols')).toEqual([]);
  await page.evaluate(() => document.getElementById('split-demo').setAttribute('data-oc-split-open', 'true'));
  await expect(page.locator('#split-rail')).toBeVisible();
});

test('data-focus-collapse folds open auxiliary panels and <details> without saving, restoring prior state on exit', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, null, WIDE);
  await expect(page.locator('#aux-open-body')).toBeVisible();
  await expect(page.locator('#aux-closed-body')).toBeHidden();
  await expect(page.locator('#aux-details')).toHaveAttribute('open', '');

  await page.click('#focus');
  await expect(page.locator('#aux-open-body')).toBeHidden();
  await expect(page.locator('#aux-open-toggle')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#aux-closed-body')).toBeHidden();
  expect(await page.locator('#aux-details').evaluate((el) => el.open)).toBe(false);
  expect(await s.saves()).toEqual([]); // never overwrote panel prefs

  await page.click('#exit');
  await expect(page.locator('#aux-open-body')).toBeVisible();
  await expect(page.locator('#aux-open-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#aux-closed-body')).toBeHidden(); // stayed closed
  expect(await page.locator('#aux-details').evaluate((el) => el.open)).toBe(true);

  // If the viewer manually re-opens a focus-folded panel during focus, exiting keeps it open cleanly.
  await page.click('#focus');
  await expect(page.locator('#aux-open-body')).toBeHidden();
  await page.click('#aux-open-toggle');
  await expect(page.locator('#aux-open-body')).toBeVisible();
  await page.click('#exit');
  await expect(page.locator('#aux-open-body')).toBeVisible();
});

// ---- auto focus: drill, select, work, and narrow/always/off modes ---------------------------

test('drilling in on a narrow main area enters focus; exiting suppresses that list for the session', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, NARROW_PREF, NARROW);
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeHidden();
  expect(await s.saves()).toEqual([]); // no sticky server saves for transient focus
  await page.click('#exit');
  await expect(page.locator('#menu')).toBeVisible();
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeVisible(); // suppressed for this list this session
});

test('a drill click that does not navigate this page never enters focus: modifier, middle, new tab, download, other origin, prevented', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, NARROW_PREF, NARROW);
  for (const modifier of ['Control', 'Meta', 'Shift', 'Alt']) {
    await page.click('#drill', { modifiers: [modifier] });
  }
  await page.click('#drill', { button: 'middle' });
  await page.evaluate(() => {
    document.addEventListener('click', (e) => e.preventDefault());
    for (const id of ['blank', 'dl', 'far']) {
      document.getElementById(id).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
    }
  });
  await page.click('#pre');
  await expect(page.locator('#menu')).toBeVisible();
  expect(await s.cls()).toBe('');
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeHidden();
});

test('only a full-page drill enters auto focus on data-frame-focus-on="drill": an htmx drill link never does (oconeco-ui#223)', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, NARROW_PREF, NARROW);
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
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeHidden();
});

test('data-frame-focus-on="select" activates on HTMX row/item clicks, ignoring checkboxes, data-frame-no-focus, and text selection', async ({ page }, testInfo) => {
  await open(page, testInfo, NARROW_PREF, NARROW);
  // Checkbox inside select tbody must not trigger focus.
  await page.click('#row-check');
  await expect(page.locator('#menu')).toBeVisible();
  // Explicit opt-out button must not trigger focus.
  await page.click('#row-nofocus');
  await expect(page.locator('#menu')).toBeVisible();
  // Modifier click must not trigger focus.
  await page.click('#hx-select', { modifiers: ['Control'] });
  await expect(page.locator('#menu')).toBeVisible();
  // Text selection must not trigger focus.
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('hx-select'));
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(r);
  });
  await page.click('#hx-select');
  await expect(page.locator('#menu')).toBeVisible();
  await page.evaluate(() => window.getSelection().removeAllRanges());

  // Plain HTMX (defaultPrevented) click on the item activates focus AND folds data-focus-collapse.
  await page.click('#hx-select');
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#details')).toBeHidden();
  await expect(page.locator('#aux-open-body')).toBeHidden();
});

test('data-frame-focus-on="work" activates when focusing an editable input, ignoring data-frame-no-focus', async ({ page }, testInfo) => {
  await open(page, testInfo, NARROW_PREF, NARROW);
  await page.focus('#work-ignored');
  await expect(page.locator('#menu')).toBeVisible();
  await page.focus('#work-input');
  await expect(page.locator('#menu')).toBeHidden();
});

test('auto-focus modes: narrow stays manual on wide screen, always enters on wide screen, off never enters', async ({ page }, testInfo) => {
  const s = await open(page, testInfo, null, WIDER);
  // Nothing saved: auto focus is off, so no click enters focus (oconeco-ui#341).
  await expect(page.locator('#afmode')).toHaveValue('off');
  await page.click('#hx-select');
  await expect(page.locator('#menu')).toBeVisible();
  // Opting into narrow: wide screen still stays manual.
  await page.click('#focus');
  await page.selectOption('#afmode', 'narrow');
  expect(await s.saves()).toEqual([
    { panelId: 'frame.autofocus', open: true },
    { panelId: 'frame.autofocus.always', open: false },
  ]);
  await page.click('#exit');
  await page.click('#hx-select');
  await expect(page.locator('#menu')).toBeVisible();

  // Switch to Auto: always -> persists both keys and works on wide screen after reload.
  await page.click('#focus');
  await page.selectOption('#afmode', 'always');
  expect(await s.saves()).toEqual([
    { panelId: 'frame.autofocus', open: true },
    { panelId: 'frame.autofocus.always', open: false },
    { panelId: 'frame.autofocus', open: true },
    { panelId: 'frame.autofocus.always', open: true },
  ]);
  await page.click('#exit');
  await page.click('#hx-select');
  await expect(page.locator('#menu')).toBeHidden();

  // Switch to Auto: off -> persists frame.autofocus=false and disables auto focus even on narrow screen.
  await page.selectOption('#afmode', 'off');
  await page.click('#exit');
  await page.setViewportSize(NARROW);
  await page.click('#hx-select');
  await expect(page.locator('#menu')).toBeVisible();
});

test('a full-page drill click carries focus once to the next page; reload returns to full view; exit suppresses the origin list', async ({ page }, testInfo) => {
  await open(page, testInfo, NARROW_PREF, NARROW);
  const listUrl = page.url();
  await page.click('#next'); // list -> detail: carries focus via one-shot sessionStorage handoff
  await page.waitForURL(/page=2/);
  expect(await page.evaluate(() => document.documentElement.className)).toBe('oc-frame-focus oc-frame-auto');
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#aux-open-body')).toBeHidden();

  // Reloading the detail page loads in full view (one-shot handoff was consumed).
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.className)).toBe('');
  await expect(page.locator('#menu')).toBeVisible();

  // Drill again from list and exit on detail -> suppresses list for this session.
  await page.goto(listUrl);
  await page.click('#next');
  await page.waitForURL(/page=2/);
  await expect(page.locator('#menu')).toBeHidden();
  await page.click('#exit');
  await expect(page.locator('#menu')).toBeVisible();

  await page.goto(listUrl);
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeVisible(); // suppressed
  // Turning focus on by hand re-arms auto entry.
  await page.click('#focus');
  await page.click('#exit');
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeHidden();
});

test('leaving auto focus is per browser session: preference stays intact, fresh session enters again', async ({ page, browser }, testInfo) => {
  const s = await open(page, testInfo, NARROW_PREF, NARROW);
  const listUrl = page.url();
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#afmode')).toHaveValue('narrow');
  await page.click('#exit');
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeVisible();
  expect(await s.saves()).toEqual([]);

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

test('Back to a list restored from bfcache returns to full view and re-applies saved sidebar and autofocus prefs', async ({ page }, testInfo) => {
  await open(page, testInfo, NARROW_PREF, NARROW);
  await page.click('#collapse');
  await page.click('#focus');
  await page.selectOption('#afmode', 'always');

  const cls = await page.evaluate(() => {
    document.documentElement.className = 'oc-frame-focus oc-frame-auto';
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    return document.documentElement.className;
  });
  expect(cls).toBe('oc-frame-collapsed');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('#exit')).toBeHidden();
  await expect(page.locator('#afmode')).toHaveValue('always');
});

// ---- Focus preservation on Focus Mode enter/exit (oconeco-ui#334) ---------------------------

test('entering Focus Mode moves focus to focus-exit and exiting returns focus to focus-toggle', async ({ page }, testInfo) => {
  await open(page, testInfo, null, WIDE);

  // Keyboard activation of Focus button -> focus hands off to Exit focus (never drops to <body>).
  await page.locator('#focus').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#focus')).toBeHidden();
  await expect(page.locator('#exit')).toBeVisible();
  await expect(page.locator('#exit')).toBeFocused();

  // Keyboard activation of Exit focus -> focus returns to Focus button.
  await page.keyboard.press('Enter');
  await expect(page.locator('#exit')).toBeHidden();
  await expect(page.locator('#focus')).toBeVisible();
  await expect(page.locator('#focus')).toBeFocused();

  // Clicking Focus / Exit also hands focus cleanly to the visible counterpart.
  await page.click('#focus');
  await expect(page.locator('#exit')).toBeFocused();
  await page.click('#exit');
  await expect(page.locator('#focus')).toBeFocused();

  // Ctrl+Shift+\ while focused inside sidebar or details (which become display: none) moves focus to focus-exit.
  await page.locator('#i1').focus();
  await page.keyboard.press('Control+Shift+Backslash');
  await expect(page.locator('#exit')).toBeFocused();

  // Ctrl+Shift+\ while focused on the autofocus selector (hidden on exit) returns focus to focus-toggle.
  await page.locator('#afmode').focus();
  await page.keyboard.press('Control+Shift+Backslash');
  await expect(page.locator('#focus')).toBeFocused();

  // Entering focus mode while editing a visible main-area input leaves focus on that input.
  await page.locator('#field').focus();
  await page.keyboard.press('Control+Shift+Backslash');
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#field')).toBeFocused();
});

test('auto-focus on data-frame-focus-on="work" keeps focus in the editor input', async ({ page }, testInfo) => {
  await open(page, testInfo, NARROW_PREF, NARROW);
  await page.locator('#work-input').focus();
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#work-input')).toBeFocused();
});

test('with no saved preference, drilling on a narrow main area never enters focus; manual toggle still works (oconeco-ui#341)', async ({ page }, testInfo) => {
  await open(page, testInfo, null, NARROW);
  await expect(page.locator('#afmode')).toHaveValue('off');
  await page.click('#drill');
  await expect(page.locator('#menu')).toBeVisible();
  await page.click('#focus');
  await expect(page.locator('#menu')).toBeHidden();
  await page.keyboard.press('Control+Shift+Backslash');
  await expect(page.locator('#menu')).toBeVisible();
});
