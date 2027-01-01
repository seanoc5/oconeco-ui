// Heuresis (working title): the omnibar as a centred, modal, tabbed search dialog (#345).
// Proposal docs/proposals/2026-11-30-omnibar-tabs.md, build step 1. Opt-in: data-omnibar-features="... heuresis".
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

const TOPIC = { type: 'TOPIC', id: 7, title: 'Settings migration', route: '/topics/7' };
const ENTRIES = [
  { id: 'a', name: 'Opportunities', route: '/opportunities', summary: 'Browse notices', sectionName: 'Data', keywords: 'notices contracts' },
  { id: 'b', name: 'Settings', route: '/settings', summary: 'Your settings', sectionName: 'Account', keywords: 'preferences' },
];

// Opens the fixture with Heuresis on; records every prefs PUT body and every Ask/agent call.
async function open(page, testInfo, opts = {}) {
  const saves = [];
  const calls = [];
  const bodies = [];
  const ctl = { entityFail: opts.entityFail || null };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    calls.push(p);
    if (p === '/api/nav/palette') {
      const answer = { json: { entries: ENTRIES, entityJump: true }, headers: { ETag: '"v1"' } };
      if (opts.paletteDelayMs) {
        return new Promise((resolve) => setTimeout(resolve, opts.paletteDelayMs)).then(() => route.fulfill(answer));
      }
      return route.fulfill(answer);
    }
    if (p === '/api/nav/palette/entities' || p === '/api/nav/palette/entities/shorthand') {
      if (ctl.hold) {
        await ctl.hold; // a slow server: the test releases the answer (oconeco-ui#443)
      }
      if (ctl.entityFail) {
        return route.fulfill(ctl.entityFail); // a failed or partial record lookup (oconeco-ui#434); the test clears it before Try again
      }
      const answer = { json: { status: 'ok', results: opts.entities || [TOPIC] } };
      if (opts.entityDelayMs) {
        return new Promise((resolve) => setTimeout(resolve, opts.entityDelayMs)).then(() => route.fulfill(answer));
      }
      return route.fulfill(answer);
    }
    if (p === '/api/v1/query/omnibar') {
      const body = JSON.parse(req.postData() || '{}');
      bodies.push(body);
      if (body.semantic && opts.semanticDelayMs) {
        return new Promise((resolve) => setTimeout(resolve, opts.semanticDelayMs)).then(() => route.fulfill({ json: { verdict: 'search', groups: [{ key: 'content', label: 'Documents', count: 1, items: [{ title: 'Settings guide', snippet: 'How to change settings', url: '/content/3', channel: 2 }] }] } }));
      }
      if (body.web) {
        return route.fulfill({ json: { verdict: 'search', groups: [{ key: 'web', label: 'Web', count: 1, items: [{ title: 'Settings on the web', snippet: 'An outside page', url: 'https://example.org/settings', channel: 'full-text', domain: 'example.org' }] }] } });
      }
      if (opts.searchStatus && opts.searchStatus !== 200) {
        return route.fulfill({ status: opts.searchStatus, body: 'search error' });
      }
      const searchAnswer = {
        json: {
          verdict: opts.searchVerdict || 'search',
          discoverUrl: opts.discoverUrl || null,
          groups: opts.searchGroups !== undefined ? opts.searchGroups : [{ key: 'content', label: 'Documents', count: 1, items: [{ title: 'Settings guide', snippet: 'How to change settings', url: '/content/3', channel: 2 }] }],
        },
      };
      if (opts.searchDelayMs) {
        return new Promise((resolve) => setTimeout(resolve, opts.searchDelayMs)).then(() => route.fulfill(searchAnswer).catch(() => {}));
      }
      return route.fulfill(searchAnswer);
    }
    if (p === '/api/v1/glossary') {
      if (opts.glossaryHandler) {
        return opts.glossaryHandler(route, new URL(req.url()));
      }
      return route.fulfill({ json: opts.glossaryAnswer || { query: '', source: 'none', entries: [] } });
    }
    if (p === '/api/prefs/panel' && req.method() === 'PUT') {
      saves.push(JSON.parse(req.postData()));
      return route.fulfill({ status: 204, body: '' });
    }
    if (opts.recentHandler && p === (opts.recentUrl || '/api/nav/recent')) {
      return opts.recentHandler(route, new URL(req.url()));
    }
    return route.fulfill({ status: 404, body: '' });
  });
  const features = opts.features || 'ask heuresis';
  let q = '&features=' + encodeURIComponent(features) + '&prefs=' + encodeURIComponent('/api/prefs/panel');
  if (opts.state) {
    q += '&state=' + encodeURIComponent(JSON.stringify(opts.state));
  }
  if (opts.recentUrl) {
    q += '&recentUrl=' + encodeURIComponent(opts.recentUrl);
  }
  if (opts.sidebarBtn) {
    q += '&sidebarBtn=1';
  }
  if (opts.launcherTab) {
    q += '&launcherTab=' + encodeURIComponent(opts.launcherTab);
  }
  await page.goto(fixtureUrl('omnibar.html', testInfo) + q);
  await expect(page.locator('#heuresis-dialog')).toHaveCount(1); // built at init, just before the keys are registered
  return { saves, calls, bodies, ctl };
}

const dialog = (page) => page.locator('#heuresis-dialog');
// Keyboard route onto the tab strip (#345): Shift+Tab from the input until a tab holds focus (only the selected tab is a Tab stop).
async function focusTabs(page) {
  for (let i = 0; i < 8; i++) {
    if (await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('role') === 'tab')) { return; }
    await page.keyboard.press('Shift+Tab');
  }
  throw new Error('never reached the tab strip');
}
const tab = (page, id) => page.locator('#heuresis-dialog [role="tab"][data-heuresis-tab="' + id + '"]');

test('Ctrl+K opens a centred modal dialog on All the first time, with the results inside it', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(dialog(page)).not.toHaveAttribute('open', '');
  await page.keyboard.press('Control+K');
  await expect(dialog(page)).toHaveAttribute('open', '');
  await expect(page.locator('#heuresis-input')).toBeFocused();
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#heuresis-dialog #command-palette-results')).toHaveCount(1);
  await page.keyboard.type('sett');
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings');
  await expect(page.locator('#command-palette-results li[role="option"]').filter({ hasText: "Ask about 'sett'" })).toHaveCount(1);
  await expect(page.locator('.heuresis-foot')).toContainText('Your settings');
  // modal: the page behind is inert until it closes
  expect(await dialog(page).evaluate((d) => d.matches(':modal'))).toBe(true);
});

test('tabs follow the endpoints: three with Ask only; two with none', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(page.locator('#heuresis-dialog [role="tab"]')).toHaveText(['All', 'Places', 'Ask']);
  await page.unrouteAll();
  await open(page, testInfo, { features: 'heuresis' });
  await expect(page.locator('#heuresis-dialog [role="tab"]')).toHaveText(['All', 'Places']);
});

test('Left/Right/Home/End on the tab strip switch tabs; Alt+arrows stay the browser\'s; Tab moves focus instead of cycling the mode', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.press('Alt+ArrowRight'); // the browser's Forward: the dialog must not treat it as a tab switch
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  await focusTabs(page);
  await expect(tab(page, 'all')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, 'places')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'places')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tab(page, 'ask')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowRight'); // wraps
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft'); // wraps back
  await expect(tab(page, 'ask')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(tab(page, 'ask')).toHaveAttribute('aria-selected', 'true');
  // roving tabindex: only the selected tab is a Tab stop
  await expect(tab(page, 'ask')).toHaveAttribute('tabindex', '0');
  await expect(tab(page, 'all')).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('Tab');
  await expect(tab(page, 'ask')).not.toBeFocused();
  await expect(tab(page, 'ask')).toHaveAttribute('aria-selected', 'true'); // Tab did not change the tab
  await expect(dialog(page)).toHaveAttribute('open', '');
});

test('All only lists: a question-shaped query does not switch to Ask (Q5)', async ({ page }, testInfo) => {
  const { calls } = await open(page, testInfo, { features: 'ask heuresis' });
  await page.keyboard.press('/');
  await page.keyboard.type('how do I change my settings?');
  await page.waitForTimeout(300);
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  expect(calls.filter((c) => c.includes('/api/agent'))).toEqual([]);
});

test('the sidebar Command button opens the Places tab; Ctrl+K still reopens the last tab and / opens All (#345)', async ({ page }, testInfo) => {
  await open(page, testInfo, { sidebarBtn: true, features: 'search ask jump heuresis' });
  await page.locator('#sidebar-command').click();
  await expect(dialog(page)).toHaveAttribute('open', '');
  await expect(tab(page, 'places')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#heuresis-input')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.locator('#after').focus();
  await page.keyboard.press('Control+K');
  await expect(tab(page, 'places')).toHaveAttribute('aria-selected', 'true'); // the last tab, not a frozen Command
  await tab(page, 'content').click();
  await page.keyboard.press('Escape');
  await page.locator('#after').focus();
  await page.keyboard.press('Control+K');
  await expect(tab(page, 'content')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await page.locator('#after').focus();
  await page.keyboard.press('/');
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
});

test('Esc closes it and returns focus; Ctrl+K then reopens the last tab used (Q3), saved through the prefs endpoint', async ({ page }, testInfo) => {
  const { saves } = await open(page, testInfo);
  await page.locator('#after').focus();
  await page.keyboard.press('Control+K');
  await tab(page, 'places').click();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).not.toHaveAttribute('open', '');
  await expect(page.locator('#after')).toBeFocused();
  await page.keyboard.press('Control+K');
  await expect(tab(page, 'places')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => saves.filter((s) => s.tab).map((s) => s.tab)).toContain('places');
  for (const s of saves) {
    expect(s.panelId).toBe('heuresis');
    expect(Object.keys(s).length).toBe(2); // one field per PUT, as the store requires
  }
});

test('a saved tab is used on open; saved box, size and layout from older versions are ignored and the dialog stays centred', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await open(page, testInfo, { state: { tab: 'ask', leftPx: 5000, topPx: 40, widthPx: 600, heightPx: 400, layout: 'flat' } });
  await page.keyboard.press('Control+K');
  await expect(tab(page, 'ask')).toHaveAttribute('aria-selected', 'true');
  const box = await dialog(page).boundingBox();
  expect(Math.round(box.width)).toBe(768);
  expect(Math.round(box.height)).toBe(512);
  expect(Math.round(box.x + box.width / 2)).toBe(600); // centred horizontally
  expect(Math.round(box.y + box.height / 2)).toBe(400); // and vertically
});

test('on a phone-sized screen the dialog fills the width less a gutter and stays centred', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 640 });
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  const box = await dialog(page).boundingBox();
  expect(box.width).toBeGreaterThan(320); // the viewport less a gutter each side
  expect(box.width).toBeLessThanOrEqual(375 - 2 * 14);
  expect(Math.round(box.x + box.width / 2)).toBe(Math.round(375 / 2)); // centred
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
});

test('the dialog cannot be dragged or resized, and nothing about its box is saved', async ({ page }, testInfo) => {
  const { saves } = await open(page, testInfo);
  await page.keyboard.press('Control+K');
  const before = await dialog(page).boundingBox();
  const grip = await page.locator('.heuresis-grip').boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 - 100, grip.y + grip.height / 2 + 50, { steps: 5 });
  await page.mouse.up();
  expect(await dialog(page).boundingBox()).toEqual(before);
  expect(await dialog(page).evaluate((d) => getComputedStyle(d).resize)).toBe('none');
  expect(saves.filter((s) => 'leftPx' in s || 'topPx' in s || 'widthPx' in s || 'heightPx' in s)).toEqual([]);
});

test('a click on the backdrop closes it, like Esc', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await expect(dialog(page)).toHaveAttribute('open', '');
  await page.mouse.click(5, 5);
  await expect(dialog(page)).not.toHaveAttribute('open', '');
});

test('typing into the header box moves the text into the dialog (launcher only, Q6); outside click closes', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.locator('#command-palette-input').click();
  await expect(dialog(page)).toHaveAttribute('open', '');
  await page.keyboard.press('Escape');
  await page.locator('#command-palette-input').focus();
  await page.keyboard.type('s');
  await expect(dialog(page)).toHaveAttribute('open', '');
  await expect(page.locator('#heuresis-input')).toBeFocused();
  await page.keyboard.type('ett');
  await expect(page.locator('#heuresis-input')).toHaveValue('sett');
  await expect(page.locator('#command-palette-input')).toHaveValue('');
  await page.mouse.click(5, 790);
  await expect(dialog(page)).not.toHaveAttribute('open', '');
});

test('without the heuresis word nothing changes: no dialog, the old dropdown', async ({ page }, testInfo) => {
  await page.route('**/api/**', (route) => (new URL(route.request().url()).pathname === '/api/nav/palette'
    ? route.fulfill({ json: { entries: ENTRIES }, headers: { ETag: '"v1"' } })
    : route.fulfill({ status: 404, body: '' })));
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=ask');
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  await page.keyboard.press('Control+K');
  await expect(page.locator('#command-palette-overlay')).not.toHaveClass(/hidden/);
  await expect(page.locator('#heuresis-dialog')).toHaveCount(0);
});

test('rows are one line with the summary after the name, and the section label is a coloured chip', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('s');
  const row = page.locator('#command-palette-results li[role="option"]').filter({ hasText: 'Settings' });
  await expect(row.locator('.heuresis-summary')).toHaveText('Your settings');
  const chip = row.locator('.heuresis-chip');
  await expect(chip).toHaveText('Account');
  await expect(chip).toHaveAttribute('data-hue', /^[0-5]$/);
  const nameBox = await row.locator('.font-medium > span').first().boundingBox();
  const summaryBox = await row.locator('.heuresis-summary').boundingBox();
  expect(Math.abs(summaryBox.y - nameBox.y)).toBeLessThan(4); // same line, not name over summary
  expect(summaryBox.x).toBeGreaterThan(nameBox.x + nameBox.width - 1);
  // the same label always gets the same colour
  const hueAgain = await page.evaluate(() => document.querySelector('.heuresis-chip').getAttribute('data-hue'));
  expect(hueAgain).toMatch(/^[0-5]$/);
});

// ---- Step 2: Content tab (the Records tab is gone: its kinds split between Places and Content, #232) ----------------------------------------------------------------

test('step 2: the Content tab appears with the search endpoint, and there is no Records tab', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis' });
  await expect(page.locator('#heuresis-dialog [role="tab"]')).toHaveText(['All', 'Places', 'Content', 'Web', 'Ask']);
});

test('Content tab searches documents only (the search endpoint), not screens', async ({ page }, testInfo) => {
  const { calls } = await open(page, testInfo, { features: 'search ask jump heuresis' });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await expect(tab(page, 'content')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings guide');
  await expect(page.locator('#command-palette-results')).not.toContainText('Your settings'); // no screen rows
  expect(calls).toContain('/api/v1/query/omnibar');
});

const QUESTION = { type: 'QUESTION', id: 9, title: 'Settings question', route: '/questions/9' };

test('Places lists screens and container records (a topic) but not content records (a question); All lists both (#232)', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis', entities: [TOPIC, QUESTION] });
  await page.keyboard.press('Control+K');
  await tab(page, 'places').click();
  await expect(tab(page, 'places')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#heuresis-input').fill('sett');
  const rows = page.locator('#command-palette-results li[role="option"]');
  await expect(rows).toHaveCount(2); // the Settings screen and the topic
  await expect(rows.nth(0)).toContainText('Settings');
  await expect(rows.nth(1)).toContainText('Settings migration');
  await expect(page.locator('#command-palette-results')).not.toContainText('Settings question');
  await tab(page, 'all').click();
  await expect(rows).toHaveCount(6); // Settings screen + topic + question + Settings guide document + Ask & Web shortcuts (#321)
  await expect(page.locator('#command-palette-results')).toContainText('Settings question');
  await expect(page.locator('#command-palette-results')).toContainText('Settings guide');
});

test('Content lists content records (a question) under the search groups, and no container records (#232)', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis', entities: [TOPIC, QUESTION] });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  const rows = page.locator('#command-palette-results li[role="option"]');
  await expect(rows.first()).toContainText('Settings guide');
  await expect(page.locator('#command-palette-results')).toContainText('Settings question');
  await expect(page.locator('#command-palette-results')).not.toContainText('Settings migration');
});

test('Content: a failed record lookup shows the error line, never "No results", and Try again works (#434)', async ({ page }, testInfo) => {
  const { ctl } = await open(page, testInfo, { features: 'search ask jump heuresis', searchGroups: [], entities: [QUESTION], entityFail: { status: 504, body: '' } });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  const line = page.locator('#command-palette-records-failed');
  await expect(line).toContainText('Couldn’t search');
  await expect(page.locator('#command-palette-failure-live')).toContainText('Couldn’t search'); // spoken through the always-present region (#432)
  await expect(line).not.toHaveAttribute('role', /.+/);
  await expect(page.locator('#command-palette-results')).not.toContainText('No results');
  await expect(page.locator('#command-palette-status')).not.toContainText('0 results'); // the failure line speaks; the count must not
  await expect(page.locator('#command-palette-status')).toHaveText('');
  ctl.entityFail = null;
  await page.locator('#command-palette-records-retry').click();
  await expect(line).toHaveCount(0);
  await expect(page.locator('#command-palette-results')).toContainText('Settings question');
  await expect(page.locator('#command-palette-status')).toHaveText('1 result');
});

test('Content: Try again re-runs only the record lookup, keeping the keyword results (#434)', async ({ page }, testInfo) => {
  const { ctl, calls } = await open(page, testInfo, { features: 'search ask jump heuresis', entities: [QUESTION], entityFail: { status: 504, body: '' } });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-records-failed')).toContainText('Couldn’t search');
  await expect(page.locator('#command-palette-results')).toContainText('Settings guide');
  await expect(page.locator('#command-palette-status')).toHaveText('1 result shown, some missing'); // one keyword row, lookup incomplete
  const searchCalls = () => calls.filter((c) => c === '/api/v1/query/omnibar').length;
  const before = searchCalls();
  ctl.entityFail = null;
  await page.locator('#command-palette-records-retry').click();
  await expect(page.locator('#command-palette-records-failed')).toHaveCount(0);
  await expect(page.locator('#command-palette-results')).toContainText('Settings question');
  await expect(page.locator('#command-palette-results')).toContainText('Settings guide');
  await expect(page.locator('#command-palette-status')).toHaveText('2 results');
  expect(searchCalls()).toBe(before); // no new keyword search
});

// Issue #443: Try again must show progress, take one request however often it is clicked, and never flash "No results".
test('Content: Try again shows "Searching…" in place of the error, sends one request for two clicks, and never says "No results" (#443)', async ({ page }, testInfo) => {
  const { ctl, calls } = await open(page, testInfo, { features: 'search ask jump heuresis', entities: [QUESTION], entityFail: { status: 504, body: '' } });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  const failed = page.locator('#command-palette-records-failed');
  await expect(failed).toContainText('Couldn’t search');
  const results = page.locator('#command-palette-results');
  await expect(results).toContainText('Settings guide'); // the keyword search has answered: Try again re-runs only the lookup
  let release;
  ctl.hold = new Promise((r) => { release = r; });
  ctl.entityFail = null;
  const lookups = () => calls.filter((c) => c === '/api/nav/palette/entities').length;
  const before = lookups();
  const retry = page.locator('#command-palette-records-retry');
  await retry.dblclick(); // two quick clicks
  await expect(page.locator('#command-palette-records-retrying')).toHaveText('Searching…');
  await expect(failed).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  await expect(page.locator('#heuresis-input')).toBeFocused();
  await expect(results).not.toContainText('No results');
  await page.waitForTimeout(400);
  await expect(page.locator('#command-palette-records-retrying')).toHaveText('Searching…');
  await expect(results).not.toContainText('No results');
  release();
  await expect(results).toContainText('Settings question');
  await expect(page.locator('#command-palette-records-retrying')).toHaveCount(0);
  expect(lookups() - before).toBe(1);
});

// #345 follow-up: showModal() makes everything outside the dialog inert, and an inert live region is not spoken.
// The fixture keeps mode-live beside the input (outside the overlay), the way an app may; corpusminder puts it inside.
test('Every live region the script writes to is inside the open dialog, and a failed lookup is written there (#345, #432)', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis', searchGroups: [], entities: [QUESTION], entityFail: { status: 504, body: '' } });
  await page.keyboard.press('Control+K');
  await expect(page.locator('#heuresis-dialog')).toHaveJSProperty('open', true);
  for (const id of ['command-palette-failure-live', 'command-palette-mode-live', 'command-palette-status', 'command-palette-empty']) {
    await expect(page.locator(`#heuresis-dialog #${id}`), `${id} must sit inside the open dialog`).toHaveCount(1);
  }
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#heuresis-dialog #command-palette-failure-live')).toContainText('Couldn’t search');
  await expect(page.locator('#heuresis-dialog #command-palette-records-failed')).toContainText('Couldn’t search');
  await expect(page.locator('#heuresis-dialog #command-palette-mode-live')).toHaveText(/mode$/); // the mode announcement is spoken from inside too
});

// Issue #443 (leftover of #447): a re-render with the same failure must not touch the live region, or a screen reader says it twice.
test('Content: a re-render with an unchanged failure leaves the live region alone (#443)', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis', entities: [QUESTION], entityFail: { status: 504, body: '' } });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  const live = page.locator('#command-palette-failure-live');
  await expect(live).toContainText('Error:');
  await expect(page.locator('#command-palette-results')).toContainText('Settings guide');
  await live.evaluate((el) => {
    window.__liveMutations = 0;
    window.__listRenders = 0;
    new MutationObserver((m) => { window.__liveMutations += m.length; }).observe(el, { childList: true, characterData: true, subtree: true });
    new MutationObserver((m) => { window.__listRenders += m.length; }).observe(document.getElementById('command-palette-results'), { childList: true });
  });
  await page.locator('#heuresis-semantic').check();
  await page.keyboard.press('Enter'); // runs the search by meaning and re-draws the list; the records lookup is not asked again, so its failure is unchanged
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__listRenders)).toBeGreaterThan(0); // the list really was rebuilt
  await expect(live).toContainText('Error:');
  expect(await page.evaluate(() => window.__liveMutations)).toBe(0);
});

test('Content: a partial record lookup shows the warning line beside the rows it did get (#434)', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis', entityFail: { json: { status: 'partial', results: [QUESTION], failures: [{ type: 'Comment', reason: 'timeout' }] } } });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-records-failed')).toContainText('Some results are missing');
  await expect(page.locator('#command-palette-results')).toContainText('Settings question');
});

test('"#" moves to Content; Ctrl+Shift+F opens Content; "g t" opens Places prefilled', async ({ page }, testInfo) => {
  const { saves } = await open(page, testInfo, { features: 'search ask jump heuresis' });
  await page.keyboard.press('Control+K');
  await page.keyboard.type('#');
  await expect(tab(page, 'content')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await page.keyboard.press('Control+Shift+F');
  await expect(dialog(page)).toHaveAttribute('open', '');
  await expect(tab(page, 'content')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await page.keyboard.press('g');
  await page.keyboard.press('t');
  await expect(tab(page, 'places')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#heuresis-input')).toHaveValue('t ');
  await expect.poll(() => saves.map((s) => s.tab).filter(Boolean)).toContain('places'); // Ctrl+K reopens Places next time
});

test('Left/Right on the tab strip step through all five tabs', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis' });
  await page.keyboard.press('Control+K');
  await focusTabs(page);
  for (const id of ['places', 'content', 'web', 'ask', 'all']) {
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, id)).toHaveAttribute('aria-selected', 'true');
  }
});

// ---- Step 2b: the Web tab ------------------------------------------------------------------------------

test('Web tab sends web:true, lists web rows with the source site, and Content still sends none', async ({ page }, testInfo) => {
  const { bodies } = await open(page, testInfo, { features: 'search ask jump heuresis' });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings guide');
  expect(bodies.some((b) => b.web)).toBe(false);
  await tab(page, 'web').click(); // same mode as Content: the query must re-run with the flag
  await expect(tab(page, 'web')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings on the web');
  await expect(page.locator('#command-palette-results')).toContainText('example.org');
  await expect(page.locator('#command-palette-results')).not.toContainText('Settings guide');
  expect(bodies[bodies.length - 1].web).toBe(true);
  await tab(page, 'content').click(); // and back: the flag goes off again
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings guide');
  expect(bodies[bodies.length - 1].web).toBeFalsy();
});

test('Web tab is absent without the search word, so SAMlytics-style apps keep their short tab set', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'ask jump heuresis' });
  await expect(page.locator('[data-heuresis-tab="web"]')).toHaveCount(0);
});

test('Web tab: Ctrl+K restores it as the last tab used, and the toggle and tab agree', async ({ page }, testInfo) => {
  const { saves, bodies } = await open(page, testInfo, { features: 'search ask jump heuresis' });
  await page.keyboard.press('Control+K');
  await tab(page, 'web').click();
  await expect(tab(page, 'web')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#command-palette-web-toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => saves.map((s) => s.tab).filter(Boolean)).toContain('web');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await page.keyboard.press('Control+K');
  await expect(tab(page, 'web')).toHaveAttribute('aria-selected', 'true');
  await page.locator('#heuresis-input').fill('settings');
  await expect.poll(() => bodies.some((b) => b.web === true)).toBe(true);
  await page.locator('#command-palette-web-toggle').click(); // toggling Web off lands on Content
  await expect(tab(page, 'content')).toHaveAttribute('aria-selected', 'true');
});

test('a saved Web tab is used on open', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis', state: { tab: 'web' } });
  await page.keyboard.press('Control+K');
  await expect(tab(page, 'web')).toHaveAttribute('aria-selected', 'true');
});

test('Web tab, close, Ctrl+Shift+F: reopens on Content and searches without web (no stale flag)', async ({ page }, testInfo) => {
  const { bodies } = await open(page, testInfo, { features: 'search ask jump heuresis' });
  await page.keyboard.press('Control+K');
  await tab(page, 'web').click();
  await expect(tab(page, 'web')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).not.toHaveAttribute('open', '');
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await page.keyboard.press('Control+Shift+F');
  await expect(dialog(page)).toHaveAttribute('open', '');
  await expect(tab(page, 'content')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#command-palette-web-toggle')).toHaveAttribute('aria-pressed', 'false');
  const before = bodies.length;
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings guide');
  expect(bodies.length).toBeGreaterThan(before);
  expect(bodies.slice(before).some((b) => b.web)).toBe(false);
});

test('leaving the Web tab for Ask does not save a transient Content tab', async ({ page }, testInfo) => {
  const { saves } = await open(page, testInfo, { features: 'search ask jump heuresis' });
  await page.keyboard.press('Control+K');
  await tab(page, 'web').click();
  await expect.poll(() => saves.map((s) => s.tab).filter(Boolean)).toContain('web');
  const mark = saves.length;
  await tab(page, 'ask').click();
  await expect(tab(page, 'ask')).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => saves.slice(mark).map((s) => s.tab).filter(Boolean)).toContain('ask');
  expect(saves.slice(mark).map((s) => s.tab).filter(Boolean)).not.toContain('content');
});

// Issue #149 (kept for the Places tab): a slow records response must never put a row the tab does not list into it.
// The slow endpoint (400 ms) makes the race deterministic: the content record arrives after the tab is already drawn.
test('Places never lists content records, even when the records response is slow (#149, #232)', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis', entityDelayMs: 400, entities: [TOPIC, QUESTION] });
  await page.keyboard.press('Control+K');
  await tab(page, 'places').click();
  await page.locator('#heuresis-input').fill('sett');
  await expect(page.locator('#command-palette-results')).toContainText('Settings migration');
  await page.waitForTimeout(700); // longer than debounce + the slow response: a late content row would have landed by now
  await expect(page.locator('#command-palette-results')).not.toContainText('Settings question');
});

// ---- "Meaning, not just words" (#156) ---------------------------------------------------------------

test('Meaning checkbox: typing sends no semantic, Enter sends semantic:true, unchecked Enter sends none', async ({ page }, testInfo) => {
  const { bodies } = await open(page, testInfo, { features: 'search ask jump heuresis' });
  await page.keyboard.press('Control+K');
  await tab(page, 'all').click();
  await expect(page.getByLabel('Meaning, not just words')).toBeHidden(); // Content tab only
  await tab(page, 'content').click();
  const box = page.getByLabel('Meaning, not just words'); // the label text is clickable
  await expect(box).toBeVisible();
  await page.getByText('Meaning, not just words').click();
  await expect(box).toBeChecked();
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings guide');
  expect(bodies.length).toBeGreaterThan(0);
  expect(bodies.some((b) => 'semantic' in b)).toBe(false);
  const before = bodies.length;
  await page.locator('#heuresis-input').press('Enter');
  await expect.poll(() => bodies.length).toBe(before + 1);
  expect(bodies[bodies.length - 1].semantic).toBe(true);
  // unchecking after a committed search re-runs it without semantic
  await box.uncheck();
  await expect.poll(() => bodies.length).toBe(before + 2);
  expect(bodies[bodies.length - 1].semantic).toBeUndefined();
  // ticking it again on the same committed search re-runs it by meaning
  await box.check();
  await expect.poll(() => bodies.length).toBe(before + 3);
  expect(bodies[bodies.length - 1].semantic).toBe(true);
});

test('Meaning checkbox: ticking it on a committed search re-runs it with semantic; the choice is saved and restored', async ({ page }, testInfo) => {
  const { bodies, saves } = await open(page, testInfo, { features: 'search ask jump heuresis' });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings guide');
  const box = page.getByLabel('Meaning, not just words');
  await box.check(); // not committed yet: no request
  await page.waitForTimeout(500);
  expect(bodies.some((b) => b.semantic)).toBe(false);
  expect(saves).toContainEqual({ panelId: 'heuresis', semantic: true });
  await box.uncheck();
  await page.waitForTimeout(500);
  expect(bodies.some((b) => b.semantic)).toBe(false);
});

test('Meaning checkbox: a saved choice is checked when the dialog opens, and it is keyboard reachable', async ({ page }, testInfo) => {
  await open(page, testInfo, { features: 'search ask jump heuresis', state: { tab: 'content', semantic: true } });
  await page.keyboard.press('Control+K');
  const box = page.getByLabel('Meaning, not just words');
  await expect(box).toBeChecked();
  await box.focus();
  await page.keyboard.press('Space');
  await expect(box).not.toBeChecked();
});

test('Meaning checkbox: a second Enter while the meaning-based search runs sends nothing and opens nothing (#156)', async ({ page }, testInfo) => {
  const { bodies } = await open(page, testInfo, { features: 'search ask jump heuresis', state: { tab: 'content', semantic: true }, semanticDelayMs: 800 });
  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings guide');
  const url = page.url();
  await page.locator('#heuresis-input').press('Enter');
  await expect.poll(() => bodies.filter((b) => b.semantic).length).toBe(1);
  await page.locator('#heuresis-input').press('Enter'); // before the response arrives
  await page.waitForTimeout(300);
  expect(bodies.filter((b) => b.semantic).length).toBe(1);
  expect(page.url()).toBe(url);
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings guide'); // answer lands
  await page.waitForTimeout(1000);
  expect(bodies.filter((b) => b.semantic).length).toBe(1);
  // once it has landed, Enter is the normal "open a row" again (and does not re-ask)
  await page.locator('#heuresis-input').press('Enter');
  await page.waitForTimeout(300);
  expect(bodies.filter((b) => b.semantic).length).toBe(1);
});

// ---- Content tab deduplication (#260) -----------------------------------------------------------------

test('Content tab deduplicates overlapping concepts and terms, preserves different kinds with the same id, and keeps count and Load more budget accurate (#260)', async ({ page }, testInfo) => {
  const searchGroups = [
    { key: 'content', label: 'Documents', count: 1, items: [{ title: 'Document forty-two', snippet: 'Doc body', url: '/content/42', channel: 'solr' }] },
    { key: 'concepts', label: 'Concepts', count: 1, items: [{ title: 'Concept forty-two', snippet: 'Concept summary', url: '/concepts/42', channel: 'solr' }] },
    { key: 'terms', label: 'Terms', count: 1, items: [{ title: 'Term seven', snippet: 'Glossary entry', url: '/terms/7', channel: 'solr' }] },
  ];
  const entities = [
    { type: 'CONCEPT', id: 42, title: 'Concept forty-two', route: '/concepts/42', group: 'CONTENT' },
    { type: 'TERM', id: 7, title: 'Term seven', route: '/terms/7', group: 'CONTENT' },
    ...Array.from({ length: 5 }, (_, i) => ({ type: 'QUESTION', id: 200 + i, title: 'Unique question ' + i, route: '/questions/' + (200 + i), group: 'CONTENT' })),
  ];
  await open(page, testInfo, { features: 'search ask jump heuresis', state: { tab: 'content', layout: 'grouped' }, paletteDelayMs: 120, searchGroups, entities });
  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('forty');
  const rows = page.locator('#command-palette-results li[role="option"]');
  await expect(rows).toHaveCount(8); // 3 search rows + all 5 unique questions; no duplicates and no dead Load more row
  await expect(rows.filter({ hasText: 'Document forty-two' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Concept forty-two' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Term seven' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Unique question 4' })).toHaveCount(1);
  await expect(page.locator('#command-palette-results [data-load-more]')).toHaveCount(0);
  await expect(page.locator('#command-palette-status')).toHaveText('8 results');
});

test('Content tab keeps row indexing aligned for keyboard navigation and click across pinned, search-group and trailing record rows (#260)', async ({ page }, testInfo) => {
  const searchGroups = [
    { key: 'concepts', label: 'Concepts', count: 2, items: [
      { title: 'Pinned concept', snippet: 'Exact id hit', url: '/concepts/850', channel: 'solr' },
      { title: 'Sibling concept', snippet: 'Second concept', url: '/concepts/851', channel: 'solr' },
    ] },
    { key: 'terms', label: 'Terms', count: 1, items: [
      { title: 'Shared term', snippet: 'Term hit', url: '/terms/9', channel: 'solr' },
    ] },
  ];
  const entities = [
    { type: 'CONCEPT', id: 850, title: 'Pinned concept', route: '/concepts/850', exact: true, group: 'CONTENT' },
    { type: 'TERM', id: 9, title: 'Shared term', route: '/terms/9', group: 'CONTENT' },
    { type: 'QUESTION', id: 9, title: 'Trailing question nine', route: '/questions/9', group: 'CONTENT' }, // same id 9, different kind: kept
  ];
  await open(page, testInfo, { features: 'search ask jump heuresis', state: { tab: 'content' }, searchGroups, entities, discoverUrl: '/discover?q=850' });
  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('850');
  const rows = page.locator('#command-palette-results li[role="option"]');
  await expect(rows).toHaveCount(5); // pinned + 1 remaining concept + 1 term + 1 trailing question + Discover
  await expect(rows.nth(0)).toContainText('Pinned concept');
  await expect(rows.nth(1)).toContainText('Sibling concept');
  await expect(rows.nth(2)).toContainText('Shared term');
  await expect(rows.nth(3)).toContainText('Trailing question nine');
  await expect(rows.nth(4)).toContainText('Open in Discover');
  await expect(page.locator('#command-palette-results .oc-group-toggle').first()).toContainText('Concepts (1)');
  await expect(page.locator('#command-palette-status')).toHaveText('4 results');

  // ArrowDown steps through headers and visible options without off-by-one drift; ArrowUp returns cleanly.
  const activeText = () => page.locator('#heuresis-input').getAttribute('aria-activedescendant')
    .then((id) => id ? page.locator('#' + id).innerText() : '');
  for (let i = 0; i < 12; i++) {
    if ((await activeText()).includes('Trailing question nine')) { break; }
    await page.keyboard.press('ArrowDown');
  }
  expect(await activeText()).toContain('Trailing question nine');
  await page.keyboard.press('ArrowDown');
  expect(await activeText()).toContain('Open in Discover');
  await page.keyboard.press('ArrowUp');
  expect(await activeText()).toContain('Trailing question nine');

  const keyNav = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes('/questions/9'));
  await page.keyboard.press('Enter');
  expect(new URL((await keyNav).url()).pathname).toBe('/questions/9');
});

test('Content tab row click opens the exact clicked search-group row after pinned deduplication (#260)', async ({ page }, testInfo) => {
  const searchGroups = [
    { key: 'concepts', label: 'Concepts', count: 2, items: [
      { title: 'Pinned concept', snippet: 'Exact id hit', url: '/concepts/850', channel: 'solr' },
      { title: 'Sibling concept', snippet: 'Second concept', url: '/concepts/851', channel: 'solr' },
    ] },
  ];
  const entities = [
    { type: 'CONCEPT', id: 850, title: 'Pinned concept', route: '/concepts/850', exact: true, group: 'CONTENT' },
  ];
  await open(page, testInfo, { features: 'search ask jump heuresis', state: { tab: 'content' }, searchGroups, entities });
  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('850');
  const rows = page.locator('#command-palette-results li[role="option"]');
  await expect(rows).toHaveCount(2);
  const clickNav = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes('/concepts/851'));
  await rows.nth(1).click();
  expect(new URL((await clickNav).url()).pathname).toBe('/concepts/851');
});

// ---- Recent tab & direct tab launcher ([data-command-palette-trigger][data-heuresis-tab]) ----

test('Recent tab is opt-in: absent without the recent feature word and never fetches /api/nav/recent', async ({ page }, testInfo) => {
  const { calls } = await open(page, testInfo, { features: 'search ask jump heuresis' });
  await expect(page.locator('#heuresis-dialog [role="tab"]')).toHaveText(['All', 'Places', 'Content', 'Web', 'Ask']);
  await page.keyboard.press('Control+K');
  expect(calls.filter((c) => c.includes('/api/nav/recent'))).toEqual([]);
});

test('Recent tab fetches recent/most_used items, filters live as you type, and navigates via ArrowDown/ArrowUp/Enter', async ({ page }, testInfo) => {
  const recentRequests = [];
  const recentItems = [
    { entityType: 'FORUM', entityId: 11, label: 'Architecture', url: '/forums/11', meta: 'Engineering desk', lastVisitedLabel: '4m ago', visitCount: 9 },
    { entityType: 'QUESTION', entityId: 22, label: 'Solr indexing lag', url: '/questions/22', meta: 'Search ops', lastVisitedLabel: '1h ago', visitCount: 3 },
    { entityType: 'DOCUMENT', entityId: 33, label: 'Deployment Runbook', url: '/documents/33', meta: 'Production checklist', lastVisitedLabel: 'Yesterday', visitCount: 15 },
  ];
  const mostUsedItems = [
    { entityType: 'DOCUMENT', entityId: 33, label: 'Deployment Runbook', url: '/documents/33', meta: 'Production checklist', lastVisitedLabel: 'Yesterday', visitCount: 15 },
    { entityType: 'FORUM', entityId: 11, label: 'Architecture', url: '/forums/11', meta: 'Engineering desk', lastVisitedLabel: '4m ago', visitCount: 9 },
  ];

  await open(page, testInfo, {
    features: 'search ask jump heuresis recent',
    recentUrl: '/api/custom/recent',
    recentHandler: (route, url) => {
      const mode = url.searchParams.get('mode');
      const limit = url.searchParams.get('limit');
      recentRequests.push({ path: url.pathname, mode, limit });
      if (mode === 'most_used') {
        // Test bare array payload shape as well as envelope shape
        return route.fulfill({ json: mostUsedItems });
      }
      return route.fulfill({ json: { mode: 'recent', items: recentItems } });
    },
  });

  await expect(page.locator('#heuresis-dialog [role="tab"]')).toHaveText(['All', 'Places', 'Content', 'Web', 'Ask', 'Recent']);
  await page.keyboard.press('Control+K');
  await tab(page, 'recent').click();
  await expect(tab(page, 'recent')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-heuresis-recent-bar]')).toBeVisible();
  await expect(page.locator('#heuresis-recent-mode-recent')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#heuresis-recent-mode-most_used')).toHaveAttribute('aria-pressed', 'false');

  const rows = page.locator('#command-palette-results li[role="option"]');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText('Architecture');
  await expect(rows.nth(0)).toContainText('4m ago');
  await expect(rows.nth(0)).toContainText('FORUM');
  expect(recentRequests).toEqual([{ path: '/api/custom/recent', mode: 'recent', limit: '50' }]);

  // Live filter across meta, entityType, and label without extra network calls.
  await page.locator('#heuresis-input').fill('search ops');
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText('Solr indexing lag');
  await expect(page.locator('[data-heuresis-recent-count]')).toHaveText('1 of 3');
  expect(recentRequests).toHaveLength(1);

  await page.locator('#heuresis-input').fill('document');
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0)).toContainText('Deployment Runbook');

  // Switch to Most used toggle: fetches ?mode=most_used&limit=50, preserves focus in #heuresis-input, re-applies filter.
  await page.locator('#heuresis-input').fill('');
  await page.locator('#heuresis-recent-mode-most_used').click();
  await expect(page.locator('#heuresis-recent-mode-most_used')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#heuresis-input')).toBeFocused();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Deployment Runbook');
  await expect(rows.nth(0)).toContainText('15 visits');
  expect(recentRequests).toEqual([
    { path: '/api/custom/recent', mode: 'recent', limit: '50' },
    { path: '/api/custom/recent', mode: 'most_used', limit: '50' },
  ]);

  // ArrowDown -> ArrowUp -> ArrowDown -> Enter navigates directly to item.url (/forums/11).
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('#heuresis-input')).toHaveAttribute('aria-activedescendant', 'command-palette-row-1');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('#heuresis-input')).toHaveAttribute('aria-activedescendant', 'command-palette-row-0');
  await page.keyboard.press('ArrowDown');
  const nav = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes('/forums/11'));
  await page.keyboard.press('Enter');
  const navUrl = new URL((await nav).url());
  expect(navUrl.pathname).toBe('/forums/11');
  expect(navUrl.search).toBe('');
});

test('[data-command-palette-trigger][data-heuresis-tab="recent"] opens Heuresis directly on the Recent tab', async ({ page }, testInfo) => {
  await open(page, testInfo, {
    features: 'search ask jump heuresis recent',
    launcherTab: 'recent',
    recentHandler: (route) => route.fulfill({
      json: { mode: 'recent', items: [{ entityType: 'FORUM', entityId: 5, label: 'Platform', url: '/forums/5', meta: 'Core', lastVisitedLabel: '2m ago', visitCount: 4 }] },
    }),
  });

  await expect(dialog(page)).not.toHaveAttribute('open', '');
  await page.locator('#tab-launcher').click();
  await expect(dialog(page)).toHaveAttribute('open', '');
  await expect(tab(page, 'recent')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#heuresis-input')).toBeFocused();
  await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(1);
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Platform');
});

test('[data-command-palette-trigger][data-heuresis-tab] falls back to Command mode when requested tab is not enabled', async ({ page }, testInfo) => {
  await open(page, testInfo, {
    features: 'ask heuresis',
    launcherTab: 'recent',
  });

  await page.locator('#tab-launcher').click();
  await expect(dialog(page)).toHaveAttribute('open', '');
  await expect(tab(page, 'places')).toHaveAttribute('aria-selected', 'true');
});

// ---- All tab always returns every opted-in group, never either/or (#321) ----

test('All tab shows Places, Content records, top 3 Documents (with More documents link), top 2 Glossary entries, and Ask/Web shortcuts in fixed order (#321)', async ({ page }, testInfo) => {
  const glossaryUrls = [];
  const places = Array.from({ length: 6 }, (_, i) => ({
    type: 'FORUM', id: 10 + i, title: 'Settings forum ' + i, route: '/forums/' + (10 + i), group: 'PLACE',
  }));
  const contentRecords = Array.from({ length: 6 }, (_, i) => ({
    type: 'QUESTION', id: 40 + i, title: 'Settings question ' + i, route: '/questions/' + (40 + i), group: 'CONTENT',
  }));
  const docs = Array.from({ length: 5 }, (_, i) => ({
    id: 70 + i, title: 'Settings doc ' + i, snippet: 'Snippet ' + i, url: '/content/' + (70 + i), channel: 'solr',
  }));
  const glossaryEntries = Array.from({ length: 4 }, (_, i) => ({
    conceptId: 90 + i, label: 'Settings term ' + i, hierarchy: 'Ops', definition: 'Definition ' + i, url: '/concepts/' + (90 + i),
  }));

  const { calls, bodies } = await open(page, testInfo, {
    features: 'search ask glossary jump heuresis',
    state: { layout: 'grouped' },
    entities: places.concat(contentRecords),
    searchGroups: [{ key: 'content', label: 'Content', count: 5, items: docs }],
    glossaryHandler: (route, url) => {
      glossaryUrls.push(url.search);
      return route.fulfill({ json: { query: 'settings', source: 'concepts', entries: glossaryEntries } });
    },
  });

  await page.keyboard.press('Control+K');
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  // Matches the "Settings" screen AND forum/question records AND documents AND glossary: nothing is suppressed.
  await page.locator('#heuresis-input').fill('settings');

  const headers = page.locator('#command-palette-results .oc-group-toggle');
  await expect(headers).toHaveCount(4);
  await expect(headers.nth(0)).toContainText('Places');
  await expect(headers.nth(1)).toContainText('Content');
  await expect(headers.nth(2)).toContainText('Documents');
  await expect(headers.nth(3)).toContainText('Glossary');

  // Caps: 5 Places (+ Load more), 5 Content (+ Load more), top 3 Documents, top 2 Glossary, + Ask + Web.
  const results = page.locator('#command-palette-results');
  await expect(results.locator('[data-load-more="PLACE"]')).toHaveCount(1);
  await expect(results.locator('[data-load-more="CONTENT"]')).toHaveCount(1);
  await expect(results.locator('li[role="option"]', { hasText: 'Settings doc ' })).toHaveCount(3);
  await expect(results).not.toContainText('Settings doc 3');
  await expect(results.locator('li[role="option"]', { hasText: 'Settings term ' })).toHaveCount(2);
  await expect(results).not.toContainText('Settings term 2');

  const options = results.locator('li[role="option"]');
  const count = await options.count();
  await expect(options.nth(count - 2)).toHaveText("Ask about 'settings'");
  await expect(options.nth(count - 1)).toHaveText("Search the web for 'settings'");

  // All never triggers an LLM call or forced-web search by itself, and sends llm=false to glossary.
  expect(calls.filter((c) => c.includes('/api/agent'))).toEqual([]);
  expect(bodies.some((b) => b.web)).toBe(false);
  expect(glossaryUrls.some((s) => s.includes('llm=false'))).toBe(true);

  // "More documents" header link opens the Content tab with the same text preserved.
  const moreDocs = results.getByRole('link', { name: 'More documents' });
  await expect(moreDocs).toBeVisible();
  await moreDocs.click();
  await expect(tab(page, 'content')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#heuresis-input')).toHaveValue('settings');
  await expect(page.locator('#heuresis-input')).toBeFocused();
  await expect(results.locator('li[role="option"]', { hasText: 'Settings doc ' })).toHaveCount(5);
});

test('All tab omits empty record and glossary groups without switching mode, and still shows Documents when no record matches (#321)', async ({ page }, testInfo) => {
  await open(page, testInfo, {
    features: 'search ask glossary jump heuresis',
    state: { layout: 'grouped' },
    entities: [],
    searchGroups: [{ key: 'content', label: 'Content', count: 2, items: [
      { id: 1, title: 'Annexation petition', snippet: 'Filed in 2019', url: '/content/1', channel: 'solr' },
      { id: 2, title: 'County boundaries', snippet: 'Map annex', url: '/content/2', channel: 'solr' },
    ] }],
    // Uncurated LLM fallback with empty entries[] must not render as a Glossary group on All.
    glossaryAnswer: { query: 'zqxjv', source: 'llm', entries: [], llmDefinition: 'Model guess' },
  });

  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('zqxjv');

  const headers = page.locator('#command-palette-results .oc-group-toggle');
  await expect(headers).toHaveCount(1);
  await expect(headers.first()).toContainText('Documents');
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#command-palette-results')).not.toContainText('Model guess');

  const options = page.locator('#command-palette-results li[role="option"]');
  await expect(options).toHaveCount(4); // 2 documents + Ask + Web
  await expect(options.nth(0)).toContainText('Annexation petition');
  await expect(page.locator('#heuresis-input')).toHaveAttribute('aria-activedescendant', 'command-palette-row-0');
});

test('All tab parallel Documents arrival does not move an active record row (#321)', async ({ page }, testInfo) => {
  const forums = [
    { type: 'FORUM', id: 1, title: 'Alpha forum one', route: '/forums/1', group: 'PLACE' },
    { type: 'FORUM', id: 2, title: 'Alpha forum two', route: '/forums/2', group: 'PLACE' },
  ];
  await open(page, testInfo, {
    features: 'search ask jump heuresis',
    entities: forums,
    searchDelayMs: 450,
    searchGroups: [{ key: 'content', label: 'Documents', count: 1, items: [{ title: 'Alpha late document', snippet: 'Late arrival', url: '/content/99', channel: 2 }] }],
  });

  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('alpha');
  await expect(page.locator('#command-palette-results li[role="option"]', { hasText: 'Alpha forum two' })).toHaveCount(1);
  await expect(page.locator('#command-palette-results')).not.toContainText('Alpha late document');

  // User moves highlight down to the second forum before Documents arrives.
  await page.keyboard.press('ArrowDown');
  const activeText = () => page.locator('#heuresis-input').getAttribute('aria-activedescendant')
    .then((id) => (id ? page.locator('#' + id).innerText() : ''));
  expect(await activeText()).toContain('Alpha forum two');

  // Documents arrives in parallel and renders below without moving the active row.
  await expect(page.locator('#command-palette-results li[role="option"]', { hasText: 'Alpha late document' })).toHaveCount(1);
  expect(await activeText()).toContain('Alpha forum two');
});

test('All tab gives up after 1.5 s on a slow search and drops only Documents on a failing search, leaving records unchanged (#321)', async ({ page }, testInfo) => {
  const forums = [
    { type: 'FORUM', id: 1, title: 'Alpha forum', route: '/forums/1', group: 'PLACE' },
  ];
  // 1) Slow search (> 1.5 s): aborted/dropped after 1.5 s, records untouched.
  await open(page, testInfo, {
    features: 'search ask jump heuresis',
    state: { layout: 'grouped' },
    entities: forums,
    searchDelayMs: 2200,
    searchGroups: [{ key: 'content', label: 'Documents', count: 1, items: [{ title: 'Too-slow document', snippet: 'Missed budget', url: '/content/88', channel: 2 }] }],
  });

  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('alpha');
  await expect(page.locator('#command-palette-results li[role="option"]', { hasText: 'Alpha forum' })).toHaveCount(1);
  await page.waitForTimeout(2500); // past both the 1.5 s budget and the 2.2 s mock delay
  await expect(page.locator('#command-palette-results li[role="option"]', { hasText: 'Alpha forum' })).toHaveCount(1);
  await expect(page.locator('#command-palette-results')).not.toContainText('Too-slow document');
  await expect(page.locator('#command-palette-results .oc-group-toggle', { hasText: 'Documents' })).toHaveCount(0);

  // 2) Failing search (HTTP 500): drops only Documents, no unavailable banner on All, records untouched.
  await page.unrouteAll();
  await open(page, testInfo, {
    features: 'search ask jump heuresis',
    state: { layout: 'grouped' },
    entities: forums,
    searchStatus: 500,
  });
  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('alpha');
  await expect(page.locator('#command-palette-results li[role="option"]', { hasText: 'Alpha forum' })).toHaveCount(1);
  await page.waitForTimeout(450);
  await expect(page.locator('#command-palette-results li[role="option"]', { hasText: 'Alpha forum' })).toHaveCount(1);
  await expect(page.locator('#command-palette-results .oc-group-toggle', { hasText: 'Documents' })).toHaveCount(0);
  await expect(page.locator('#command-palette-results')).not.toContainText('Search is unavailable');
});

test('All tab explicit Ask and Web rows switch to those tabs with the query preserved (#321)', async ({ page }, testInfo) => {
  const { calls, bodies } = await open(page, testInfo, {
    features: 'search ask jump heuresis',
    entities: [],
    searchGroups: [],
  });

  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('settings');
  const askRow = page.locator('#command-palette-results li[role="option"]', { hasText: "Ask about 'settings'" });
  const webRow = page.locator('#command-palette-results li[role="option"]', { hasText: "Search the web for 'settings'" });
  await expect(askRow).toHaveCount(1);
  await expect(webRow).toHaveCount(1);
  expect(calls.filter((c) => c.includes('/api/agent'))).toEqual([]);
  expect(bodies.some((b) => b.web)).toBe(false);

  // Clicking "Ask about 'settings'" switches to the Ask tab with 'settings' kept; still no LLM call until Enter on Ask.
  await askRow.click();
  await expect(tab(page, 'ask')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#heuresis-input')).toHaveValue('settings');
  await expect(page.locator('#command-palette-results li[role="option"]')).toContainText('Ask: settings');
  expect(calls.filter((c) => c.includes('/api/agent'))).toEqual([]);

  // Back to All, then activate "Search the web for 'settings'" -> switches to the Web tab and runs web:true there.
  await tab(page, 'all').click();
  await expect(webRow).toHaveCount(1);
  await webRow.click();
  await expect(tab(page, 'web')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#heuresis-input')).toHaveValue('settings');
  await expect(page.locator('#command-palette-results li[role="option"]').first()).toContainText('Settings on the web');
  expect(bodies.some((b) => b.web === true)).toBe(true);
});

test('All tab collapsing the Documents group shows its row count and keeps More documents clickable (#321)', async ({ page }, testInfo) => {
  const docs = Array.from({ length: 5 }, (_, i) => ({
    id: 70 + i, title: 'Settings doc ' + i, snippet: 'Snippet ' + i, url: '/content/' + (70 + i), channel: 'solr',
  }));
  await open(page, testInfo, {
    features: 'search ask jump heuresis',
    entities: [],
    searchGroups: [{ key: 'content', label: 'Content', count: 5, items: docs }],
  });

  await page.keyboard.press('Control+K');
  await page.locator('#heuresis-input').fill('settings');

  const results = page.locator('#command-palette-results');
  const docsToggle = results.locator('.oc-group-toggle', { hasText: 'Documents' });
  await expect(docsToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(docsToggle).not.toContainText('Documents (3)');
  await expect(results.locator('li[role="option"]:visible', { hasText: 'Settings doc ' })).toHaveCount(3);
  expect((await docsToggle.boundingBox()).width).toBeGreaterThan(300);

  await docsToggle.click();
  await expect(docsToggle).toHaveAttribute('aria-expanded', 'false');
  await expect(docsToggle).toContainText('Documents (3)');
  await expect(results.locator('li[role="option"]:visible', { hasText: 'Settings doc ' })).toHaveCount(0);
  await expect(results.getByRole('link', { name: 'More documents' })).toBeVisible();

  await docsToggle.click();
  await expect(docsToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(docsToggle).not.toContainText('Documents (3)');
  await expect(results.locator('li[role="option"]:visible', { hasText: 'Settings doc ' })).toHaveCount(3);
});

const ITEMS_5062 = [
  { type: 'ITEM', id: 50624, code: '5062D', title: 'Fourth sub-item of 5062', route: '/items/50624', group: 'CONTENT' },
  { type: 'ITEM', id: 50621, code: '5062A', title: 'First sub-item of 5062', route: '/items/50621', group: 'CONTENT' },
  { type: 'ITEM', id: 50622, code: '5062B', title: 'Second sub-item of 5062', route: '/items/50622', group: 'CONTENT' },
  { type: 'ITEM', id: 50623, code: '5062C', title: 'Third sub-item of 5062', route: '/items/50623', group: 'CONTENT' },
];

const SEARCH_GROUPS_5062 = [
  { key: 'content', label: 'Content', count: 1, items: [
    { id: 901, title: 'Release note mentioning 5062', snippet: 'See item 5062', url: '/content/901', channel: 'solr' },
  ] },
  { key: 'web', label: 'Web', count: 1, items: [
    { title: 'RFC 5062 on the web', snippet: 'External hit', url: 'https://example.org/rfc5062', channel: 'full-text', domain: 'example.org' },
  ] },
  { key: 'other', label: 'Other', count: 1, items: [
    { title: 'Other 5062 reference', snippet: 'Misc hit', url: '/other/5062', channel: 'full-text' },
  ] },
];

test('All tab typing an item number (5062) on a fresh open shows the item rows with no click and keeps All highlighted (#321)', async ({ page }, testInfo) => {
  const { bodies } = await open(page, testInfo, {
    features: 'search ask jump heuresis',
    entities: ITEMS_5062,
    searchGroups: SEARCH_GROUPS_5062,
  });

  await page.keyboard.press('Control+K');
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.type('5062');

  const results = page.locator('#command-palette-results');
  // Wait until the omnibar search response for 5062 has also landed (on main, that verdict wiped the item rows).
  await expect.poll(() => bodies.some((b) => b.q === '5062')).toBe(true);
  await expect(results).toContainText('Release note mentioning 5062');
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');

  const options = results.locator('li[role="option"]');
  await expect(options).toHaveCount(7); // 4 item rows + 1 document + Ask + Web
  await expect(options.nth(0)).toContainText('5062D');
  await expect(options.nth(1)).toContainText('5062A');
  await expect(options.nth(2)).toContainText('5062B');
  await expect(options.nth(3)).toContainText('5062C');
  await expect(options.nth(4)).toContainText('Release note mentioning 5062');
  await expect(options.nth(5)).toHaveText("Ask about '5062'");
  await expect(options.nth(6)).toHaveText("Search the web for '5062'");
  await expect(results).not.toContainText('RFC 5062 on the web');
  await expect(results).not.toContainText('Other 5062 reference');
});

test('All tab clicking All first and then typing 5062 gives the same item rows (#321)', async ({ page }, testInfo) => {
  const { bodies } = await open(page, testInfo, {
    features: 'search ask jump heuresis',
    entities: ITEMS_5062,
    searchGroups: SEARCH_GROUPS_5062,
  });

  await page.keyboard.press('Control+K');
  await tab(page, 'all').click();
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.type('5062');

  const results = page.locator('#command-palette-results');
  await expect.poll(() => bodies.some((b) => b.q === '5062')).toBe(true);
  await expect(results).toContainText('Release note mentioning 5062');
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');

  const options = results.locator('li[role="option"]');
  await expect(options).toHaveCount(7);
  await expect(options.nth(0)).toContainText('5062D');
  await expect(options.nth(1)).toContainText('5062A');
  await expect(options.nth(2)).toContainText('5062B');
  await expect(options.nth(3)).toContainText('5062C');
  await expect(options.nth(4)).toContainText('Release note mentioning 5062');
  await expect(options.nth(5)).toHaveText("Ask about '5062'");
  await expect(options.nth(6)).toHaveText("Search the web for '5062'");
});

test('All tab a search answer arriving after the 5062 item rows does not remove or move them (#321)', async ({ page }, testInfo) => {
  await open(page, testInfo, {
    features: 'search ask jump heuresis',
    entities: ITEMS_5062,
    searchDelayMs: 450,
    searchGroups: SEARCH_GROUPS_5062,
  });

  await page.keyboard.press('Control+K');
  await page.keyboard.type('5062');

  const results = page.locator('#command-palette-results');
  const options = results.locator('li[role="option"]');
  // Item rows arrive first while the search endpoint is still in flight.
  await expect(options.nth(0)).toContainText('5062D');
  await expect(options.nth(1)).toContainText('5062A');
  await expect(options.nth(2)).toContainText('5062B');
  await expect(options.nth(3)).toContainText('5062C');
  await expect(results).not.toContainText('Release note mentioning 5062');

  const beforeBoxes = await Promise.all([0, 1, 2, 3].map((i) => options.nth(i).boundingBox()));
  await page.keyboard.press('ArrowDown');
  const activeText = () => page.locator('#heuresis-input').getAttribute('aria-activedescendant')
    .then((id) => (id ? page.locator('#' + id).innerText() : ''));
  expect(await activeText()).toContain('5062A');

  // Search answer lands below: the four item rows keep their presence, order, y-positions, and active highlight.
  await expect(results).toContainText('Release note mentioning 5062');
  await expect(tab(page, 'all')).toHaveAttribute('aria-selected', 'true');
  await expect(options).toHaveCount(7);
  await expect(options.nth(0)).toContainText('5062D');
  await expect(options.nth(1)).toContainText('5062A');
  await expect(options.nth(2)).toContainText('5062B');
  await expect(options.nth(3)).toContainText('5062C');
  await expect(options.nth(4)).toContainText('Release note mentioning 5062');
  const afterBoxes = await Promise.all([0, 1, 2, 3].map((i) => options.nth(i).boundingBox()));
  for (let i = 0; i < 4; i++) {
    expect(Math.round(afterBoxes[i].y)).toBe(Math.round(beforeBoxes[i].y));
  }
  expect(await activeText()).toContain('5062A');
});

// ---- A click that straddles a list rebuild (#439) ----
// The record lookup lands between the press and the release of a click. Today the list is rebuilt, the pressed node is replaced,
// and the browser never sends the click. The press has to survive the rebuild.

async function pressHoldRebuildRelease(page, locator, rebuild) {
  const box = await locator.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await rebuild(); // the list is rebuilt while the button is still down
  await page.waitForTimeout(300);
  await page.mouse.up();
}

test('All: a click on "More documents" survives a list rebuild between press and release (#439)', async ({ page }, testInfo) => {
  const docs = Array.from({ length: 5 }, (_, i) => ({
    id: 70 + i, title: 'Settings doc ' + i, snippet: 'Snippet ' + i, url: '/content/' + (70 + i), channel: 'solr',
  }));
  const { ctl } = await open(page, testInfo, {
    features: 'search ask jump heuresis',
    state: { layout: 'grouped' },
    entities: [QUESTION],
    searchGroups: [{ key: 'content', label: 'Content', count: 5, items: docs }],
  });
  await page.keyboard.press('Control+K');
  let release;
  ctl.hold = new Promise((r) => { release = r; }); // the record lookup is slow: it answers while the mouse is down
  await page.locator('#heuresis-input').fill('settings');
  const results = page.locator('#command-palette-results');
  const moreDocs = results.getByRole('link', { name: 'More documents' });
  await expect(moreDocs).toBeVisible();
  await pressHoldRebuildRelease(page, moreDocs, async () => { // the answer lands (and the list is rebuilt, or held) while the mouse is down
    release();
  });
  await expect(tab(page, 'content')).toHaveAttribute('aria-selected', 'true');
  await expect(results).toContainText('Settings question'); // the held rebuild still ran after the click
});

test('Content: a click on "Try again" survives the keyword results landing between press and release (#439)', async ({ page }, testInfo) => {
  const { ctl, calls } = await open(page, testInfo, { features: 'search ask jump heuresis', entities: [QUESTION], entityFail: { status: 504, body: '' }, searchDelayMs: 900 });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  const retry = page.locator('#command-palette-records-retry');
  await expect(retry).toBeVisible(); // the lookup failed at once; the keyword search is still out
  ctl.entityFail = null;
  const lookups = () => calls.filter((c) => c === '/api/nav/palette/entities').length;
  const before = lookups();
  const box = await retry.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1500); // the keyword answer lands while the mouse is down
  await page.mouse.up();
  await expect(page.locator('#command-palette-results')).toContainText('Settings question'); // the click reached Try again and the lookup answered
  expect(lookups() - before).toBe(1);
});

// Leftover of #443 (issue comment): the "Searching…" wait for a Try again lookup ends when the lookup is cancelled, not only when it answers.
test('Content: editing the query while a Try again lookup is out ends its "Searching…" line (#439)', async ({ page }, testInfo) => {
  const { ctl } = await open(page, testInfo, { features: 'search ask jump heuresis', entities: [QUESTION], entityFail: { status: 504, body: '' } });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-results')).toContainText('Settings guide');
  ctl.hold = new Promise(() => {}); // never answers
  ctl.entityFail = null;
  await page.locator('#command-palette-records-retry').click();
  await expect(page.locator('#command-palette-records-retrying')).toHaveText('Searching…');
  await page.locator('#heuresis-input').fill('settings guide');
  await expect(page.locator('#command-palette-results')).toContainText('Settings guide');
  await expect(page.locator('#command-palette-records-retrying')).toHaveCount(0);
});

test('Content: closing and reopening the palette while a Try again lookup is out ends its "Searching…" line (#439)', async ({ page }, testInfo) => {
  const { ctl } = await open(page, testInfo, { features: 'search ask jump heuresis', entities: [QUESTION], entityFail: { status: 504, body: '' } });
  await page.keyboard.press('Control+K');
  await tab(page, 'content').click();
  await page.locator('#heuresis-input').fill('settings');
  await expect(page.locator('#command-palette-results')).toContainText('Settings guide');
  ctl.hold = new Promise(() => {});
  ctl.entityFail = null;
  await page.locator('#command-palette-records-retry').click();
  await expect(page.locator('#command-palette-records-retrying')).toHaveText('Searching…');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).not.toHaveAttribute('open', '');
  await page.keyboard.press('Control+K');
  await expect(dialog(page)).toHaveAttribute('open', '');
  await expect(page.locator('#command-palette-records-retrying')).toHaveCount(0);
});

// ---- Touch taps: pointerup and click can be separate tasks (#439, review of PR #455) ----
// A browser may send the click of a tap after pointerup in a later task. The rebuild must wait for that click.

async function tapParts(page, locator) {
  const handle = await locator.elementHandle();
  const point = async (type, extra) => handle.evaluate((el, a) => {
    const r = el.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, composed: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: a.buttons };
    el.dispatchEvent(new PointerEvent(a.type, init));
  }, { type, buttons: extra });
  return {
    down: () => point('pointerdown', 1),
    up: () => point('pointerup', 0),
    // What a browser does: the click goes to the pressed node only if that node is still on the page.
    click: () => handle.evaluate((el) => { if (el.isConnected) { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })); } }),
  };
}

async function openWithMoreDocs(page, testInfo) {
  const docs = Array.from({ length: 5 }, (_, i) => ({
    id: 70 + i, title: 'Settings doc ' + i, snippet: 'Snippet ' + i, url: '/content/' + (70 + i), channel: 'solr',
  }));
  const o = await open(page, testInfo, {
    features: 'search ask jump heuresis',
    state: { layout: 'grouped' },
    entities: [QUESTION],
    searchGroups: [{ key: 'content', label: 'Content', count: 5, items: docs }],
  });
  await page.keyboard.press('Control+K');
  let release;
  o.ctl.hold = new Promise((r) => { release = r; });
  await page.locator('#heuresis-input').fill('settings');
  const moreDocs = page.locator('#command-palette-results').getByRole('link', { name: 'More documents' });
  await expect(moreDocs).toBeVisible();
  return { ...o, release, moreDocs };
}

test('All: a tap whose click arrives in a later task than pointerup still reaches "More documents" (#439)', async ({ page }, testInfo) => {
  const { release, moreDocs } = await openWithMoreDocs(page, testInfo);
  const tap = await tapParts(page, moreDocs);
  await tap.down();
  release(); // the record lookup answers while the finger is down
  await page.waitForTimeout(300);
  await tap.up();
  await page.waitForTimeout(100); // the click comes in a later task, before the fallback wait runs out
  await tap.click();
  await expect(tab(page, 'content')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#command-palette-results')).toContainText('Settings question'); // the held rebuild ran after the click
});

test('All: a press released with no click still shows the held results (#439)', async ({ page }, testInfo) => {
  const { release, moreDocs } = await openWithMoreDocs(page, testInfo);
  const tap = await tapParts(page, moreDocs);
  await tap.down();
  release();
  await page.waitForTimeout(300);
  await expect(page.locator('#command-palette-results')).not.toContainText('Settings question'); // held while the pointer is down
  await tap.up(); // dragged off the row or a long press: no click follows
  await expect(page.locator('#command-palette-results')).toContainText('Settings question');
});

test('All: closing the palette mid-press and reopening it leaves the list free to update (#439)', async ({ page }, testInfo) => {
  const { release, moreDocs } = await openWithMoreDocs(page, testInfo);
  const tap = await tapParts(page, moreDocs);
  await tap.down();
  await page.keyboard.press('Escape'); // closed with the finger still down; no pointerup is ever seen
  await expect(dialog(page)).not.toHaveAttribute('open', '');
  await page.keyboard.press('Control+K');
  await expect(dialog(page)).toHaveAttribute('open', '');
  release();
  await page.locator('#heuresis-input').fill('settings guide');
  await expect(page.locator('#command-palette-results')).toContainText('Settings question');
});
