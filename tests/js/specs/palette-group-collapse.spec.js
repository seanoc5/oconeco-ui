// Issue #228: palette result groups collapse, are remembered per tab + group, and report a toggle.
const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

const GROUPS = [
  { key: 'content', label: 'Content', count: 3, items: [1, 2, 3].map((n) => ({ title: 'Doc ' + n, snippet: 's', url: '/c/' + n, channel: 2 })) },
  { key: 'web', label: 'Web', count: 2, items: [1, 2].map((n) => ({ title: 'Page ' + n, snippet: 's', url: 'https://example.org/' + n, channel: 'full-text', domain: 'example.org' })) },
];

async function open(page, testInfo, init) {
  await page.addInitScript((script) => { if (script) { new Function(script)(); } }, init || '');
  await page.route('**/api/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/nav/palette') {
      return route.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } });
    }
    if (p === '/api/v1/query/omnibar') {
      return route.fulfill({ json: { verdict: 'search', groups: GROUPS } });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=search');
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  await page.keyboard.press('Control+K');
  await page.keyboard.type('#abc');
  await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(5);
}

const active = (page) => page.locator('#command-palette-input').getAttribute('aria-activedescendant');
const headerId = (page, label) => toggle(page, label).getAttribute('id');
const toggle = (page, label) => page.locator('#command-palette-results .oc-group-toggle', { hasText: label });

test('clicking a header collapses and expands its group; aria-expanded follows', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const web = toggle(page, 'Web');
  await expect(web).toHaveAttribute('aria-expanded', 'true');
  await web.click();
  await expect(web).toHaveAttribute('aria-expanded', 'false');
  await expect(web).toContainText('Web (2)');
  await expect(page.locator('#command-palette-results [role="option"]:visible')).toHaveCount(3);
  const controls = await web.getAttribute('aria-controls');
  await expect(page.locator('#' + controls)).toBeHidden();
  await web.click();
  await expect(web).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#command-palette-results [role="option"]:visible')).toHaveCount(5);
});

test('outside Heuresis: group toggle spans the heading row content width so clicking the far right toggles it (#321)', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const web = toggle(page, 'Web');
  const dims = await web.evaluate((btn) => {
    const li = btn.parentElement;
    const cs = getComputedStyle(li);
    const contentWidth = li.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return { toggleWidth: btn.getBoundingClientRect().width, contentWidth };
  });
  expect(dims.contentWidth).toBeGreaterThan(200);
  expect(Math.abs(dims.toggleWidth - dims.contentWidth)).toBeLessThan(1);

  const headerRow = page.locator('#command-palette-results [data-group-key="Web"]');
  const headerBox = await headerRow.boundingBox();
  await headerRow.click({ position: { x: headerBox.width - 24, y: headerBox.height / 2 } });
  await expect(web).toHaveAttribute('aria-expanded', 'false');
  await expect(web).toContainText('Web (2)');
});

test('Enter, Space and Left/Right on a focused header toggle it', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const web = toggle(page, 'Web');
  await web.focus();
  await page.keyboard.press('Enter');
  await expect(web).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Space');
  await expect(web).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(web).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowLeft'); // already collapsed: no change
  await expect(web).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight');
  await expect(web).toHaveAttribute('aria-expanded', 'true');
});

test('arrow keys skip rows of a collapsed group', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await toggle(page, 'Content').click();
  const input = page.locator('#command-palette-input');
  await input.focus();
  // The highlight moved off the collapsed first group onto the first visible row.
  await expect(input).toHaveAttribute('aria-activedescendant', 'command-palette-row-3');
  await page.keyboard.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', 'command-palette-row-4');
  await page.keyboard.press('ArrowDown'); // wraps to the collapsed Content header; rows 0-2 stay skipped
  expect(await active(page)).toBe(await headerId(page, 'Content'));
  await page.keyboard.press('ArrowDown'); // Web's header is the next stop
  expect(await active(page)).toBe(await headerId(page, 'Web'));
  await page.keyboard.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', 'command-palette-row-3');
});

test('a collapse lasts for the page only: nothing is written to localStorage, and a reload starts expanded (#345)', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await toggle(page, 'Web').click();
  await expect(toggle(page, 'Web')).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.indexOf('collapsedGroups') !== -1))).toEqual([]);
  await page.reload();
  await page.keyboard.press('Control+K');
  await page.keyboard.type('#abc');
  await expect(toggle(page, 'Web')).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle(page, 'Content')).toHaveAttribute('aria-expanded', 'true');
});

test('onGroupToggle and the DOM event fire once per toggle with the documented fields', async ({ page }, testInfo) => {
  await open(page, testInfo, `
    window.__calls = []; window.__events = [];
    window.ocPaletteOptions = { onGroupToggle: function (d) { window.__calls.push(d); } };
    document.addEventListener('oconeco:palette-group-toggle', function (e) { window.__events.push(e.detail); });`);
  await toggle(page, 'Web').click();
  const calls = await page.evaluate(() => window.__calls);
  const events = await page.evaluate(() => window.__events);
  expect(calls).toHaveLength(1);
  expect(events).toEqual(calls);
  expect(calls[0]).toMatchObject({ group: 'Web', collapsed: true, rowCount: 2, groupOrder: 1 });
  expect(typeof calls[0].query).toBe('string');
  expect(typeof calls[0].tab).toBe('string');
  await toggle(page, 'Web').click();
  expect(await page.evaluate(() => window.__calls.length)).toBe(2);
  expect(await page.evaluate(() => window.__calls[1].collapsed)).toBe(false);
});

test('a collapsedGroups list saved by an older version in localStorage is ignored', async ({ page }, testInfo) => {
  await open(page, testInfo, `
    localStorage.setItem('oconeco.palette.collapsedGroups.v1', JSON.stringify({ 'search\\u001fWeb': true, 'search\\u001fContent': true }));`);
  await expect(toggle(page, 'Web')).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle(page, 'Content')).toHaveAttribute('aria-expanded', 'true');
});

test('collapsedGroups from the app collapses the named group', async ({ page }, testInfo) => {
  await open(page, testInfo, `window.ocPaletteOptions = { collapsedGroups: [{ tab: 'search', group: 'Web' }] };`);
  await expect(toggle(page, 'Web')).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle(page, 'Content')).toHaveAttribute('aria-expanded', 'true');
});

// Keyboard-only path (no Heuresis, so Tab cycles modes and never reaches a header).

test('outside Heuresis: ArrowUp from a group\'s first row lands on its header; Left/Right/Enter collapse and expand', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const input = page.locator('#command-palette-input');
  await input.focus();
  await expect(input).toHaveAttribute('aria-activedescendant', 'command-palette-row-0');
  // rows 0-2 are Content, 3-4 are Web: walk down to Web's first row (past the Web header), then Up onto the header.
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); }
  await expect(input).toHaveAttribute('aria-activedescendant', 'command-palette-row-3');
  await page.keyboard.press('ArrowUp');
  expect(await active(page)).toBe(await headerId(page, 'Web'));
  await page.keyboard.press('ArrowLeft');
  await expect(toggle(page, 'Web')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowRight');
  await expect(toggle(page, 'Web')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Enter');
  await expect(toggle(page, 'Web')).toHaveAttribute('aria-expanded', 'false');
  await expect(page).toHaveURL(/omnibar\.html/); // Enter on a header opens nothing
  await page.keyboard.press('Enter');
  await expect(toggle(page, 'Web')).toHaveAttribute('aria-expanded', 'true');
});

test('outside Heuresis: Up/Down visit every header, skipping rows of a collapsed group', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const input = page.locator('#command-palette-input');
  await input.focus();
  await page.keyboard.press('ArrowUp'); // from row 0: Content's header
  expect(await active(page)).toBe(await headerId(page, 'Content'));
  await page.keyboard.press('ArrowLeft'); // collapse Content
  await expect(toggle(page, 'Content')).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('ArrowDown'); // next stop is Web's header, not Content's hidden rows
  expect(await active(page)).toBe(await headerId(page, 'Web'));
  await page.keyboard.press('ArrowDown');
  await expect(input).toHaveAttribute('aria-activedescendant', 'command-palette-row-3');
});

test('a group with no rows has no toggle and keeps its notice visible', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem('oconeco.palette.collapsedGroups.v1', JSON.stringify({ 'search\u001fWeb': true }));
  });
  await page.route('**/api/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/nav/palette') { return route.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } }); }
    if (p === '/api/v1/query/omnibar') {
      return route.fulfill({ json: { verdict: 'search', groups: [GROUPS[0]], webNotice: { message: 'No web results for this query.' } } });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=search');
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  await page.keyboard.press('Control+K');
  await page.keyboard.type('#abc');
  await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(3);
  await expect(page.locator('#command-palette-results')).toContainText('No web results for this query.');
  await expect(toggle(page, 'Web')).toHaveCount(0); // no toggle for an empty group, even with stale saved state
  await expect(page.locator('#command-palette-results')).not.toContainText('Web (0)');
});

// Issue #233: Enter (and its modifier forms) on a highlighted header never opens a row.

async function highlightHeader(page, testInfo, label) {
  await open(page, testInfo);
  const input = page.locator('#command-palette-input');
  await input.focus();
  await page.keyboard.press('ArrowUp'); // from row 0: Content's header
  expect(await active(page)).toBe(await headerId(page, label));
  return input;
}

for (const combo of ['Control+Enter', 'Meta+Enter', 'Shift+Enter']) {
  test('outside Heuresis: ' + combo + ' on a highlighted header opens nothing and leaves the group alone (#233)', async ({ page }, testInfo) => {
    const opened = [];
    page.context().on('page', (p) => opened.push(p)); // Ctrl/Cmd+Enter opens a row in a new tab
    await highlightHeader(page, testInfo, 'Content');
    await page.keyboard.press(combo);
    await page.waitForTimeout(300);
    expect(opened).toHaveLength(0);
    await expect(page).toHaveURL(/omnibar\.html/);
    await expect(toggle(page, 'Content')).toHaveAttribute('aria-expanded', 'true');
    expect(await active(page)).toBe(await headerId(page, 'Content'));
  });
}

test('outside Heuresis: plain Enter on a highlighted header only toggles it (#233)', async ({ page }, testInfo) => {
  await highlightHeader(page, testInfo, 'Content');
  await page.keyboard.press('Enter');
  await expect(toggle(page, 'Content')).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/omnibar\.html/);
});

// A late refresh (the "Search in" answer landing and re-rendering the list) replaces every header
// element. The highlight must stay on the same group's header, so Enter still means "toggle".
const activeH = (page) => page.locator('#heuresis-input').getAttribute('aria-activedescendant');
async function openLateRefresh(page, testInfo) {
  let release;
  const held = new Promise((r) => { release = r; });
  await page.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/nav/palette') { return route.fulfill({ json: { entries: [], entityJump: true }, headers: { ETag: '"v1"' } }); }
    if (p === '/api/nav/palette/entities') {
      return route.fulfill({ json: { status: 'ok', results: [{ type: 'FORUM', id: 1, title: 'Alpha forum', route: '/forums/1' }, { type: 'FORUM', id: 2, title: 'Alpha two', route: '/forums/2' }] } });
    }
    if (p === '/api/v1/me/palette-types') {
      await held; // the "Search in" answer is late: it lands after the highlight has been placed
      return route.fulfill({ json: { types: [{ key: 'Forum', label: 'Forums', defaultOn: true, on: true }, { key: 'Web', label: 'Web search', defaultOn: true, on: true }] } });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=' + encodeURIComponent('jump heuresis') + '&state=' + encodeURIComponent(JSON.stringify({}))); // headers exist in the one grouped layout (#232, #345)
  // Readiness wait, like open()'s mode-chip wait (the chip stays empty without the search feature, so wait on Heuresis's
  // own init mark): the palette script must have initialised before Ctrl+K, or the key is lost on a slow host.
  await expect(page.locator('#command-palette-input')).toHaveAttribute('aria-haspopup', 'dialog');
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(2);
  return release;
}

test('a late refresh keeps the header highlight, so Enter and Ctrl+Enter still open nothing (#233)', async ({ page }, testInfo) => {
  const release = await openLateRefresh(page, testInfo);
  await page.keyboard.press('ArrowUp'); // from row 0: the Places header
  const before = await toggle(page, 'Places').getAttribute('id');
  expect(await activeH(page)).toBe(before);
  release(); // the late answer re-renders the list (adds the Web row) under the highlighted header
  await expect(page.locator('[data-web-handoff]')).toHaveCount(1);
  const after = await toggle(page, 'Places').getAttribute('id');
  expect(after).not.toBe(before); // a brand-new header element...
  expect(await activeH(page)).toBe(after); // ...and the highlight followed it
  const opened = [];
  page.context().on('page', (p) => opened.push(p));
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(300);
  expect(opened).toHaveLength(0);
  await expect(page).toHaveURL(/omnibar\.html/);
  await page.keyboard.press('Enter');
  await expect(toggle(page, 'Places')).toHaveAttribute('aria-expanded', 'false');
  await expect(page).toHaveURL(/omnibar\.html/);
});

// With the highlighted header's group collapsed no row is selected; the refresh must not auto-pick one.
test('a late refresh keeps the highlight on a collapsed group\'s header; Enter expands it, opens nothing (#233)', async ({ page }, testInfo) => {
  const release = await openLateRefresh(page, testInfo);
  await toggle(page, 'Places').click(); // collapse: the only group, so no visible row is selected
  await page.locator('#heuresis-input').focus();
  await page.keyboard.press('ArrowDown'); // first stop is the (collapsed) header
  expect(await activeH(page)).toBe(await toggle(page, 'Places').getAttribute('id'));
  release(); // the late answer adds the Web row after the collapsed group
  await expect(page.locator('[data-web-handoff]')).toHaveCount(1);
  expect(await activeH(page)).toBe(await toggle(page, 'Places').getAttribute('id'));
  const opened = [];
  page.context().on('page', (p) => opened.push(p));
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(300);
  expect(opened).toHaveLength(0);
  await page.keyboard.press('Enter');
  await expect(toggle(page, 'Places')).toHaveAttribute('aria-expanded', 'true');
  await expect(page).toHaveURL(/omnibar\.html/);
});
