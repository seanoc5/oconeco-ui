// oconeco-ui#172: the "Search in" toggle row in the Heuresis dialog, and the Web hand-off row.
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

const PAGES = { key: 'Pages', label: 'Pages & commands', defaultOn: true, on: true };
const ENTRIES = [
  { id: 'kit', name: 'UI Kit', route: '/ui-kit', summary: 'Component gallery', sectionName: 'Admin', keywords: 'components' },
  { id: 'info', name: 'App Info', route: '/app-info', summary: 'Version, build and button details', sectionName: 'Admin', keywords: 'about' },
];
const KINDS = () => [
  { key: 'Forum', label: 'Forums', defaultOn: true, on: true },
  { key: 'Comment', label: 'Comments', defaultOn: false, on: false },
  { key: 'Web', label: 'Web search (hand off to Discover)', defaultOn: false, on: false },
];

// Stateful stand-in for corpusminder: GET/PUT of the choice, and an entity lookup that answers by it.
async function open(page, testInfo, opts = {}) {
  const state = { types: opts.pages ? [PAGES, ...KINDS()] : KINDS(), entityFail: opts.entityFail || null, entityCalls: 0, puts: [], urls: [], getStatus: opts.getStatus || 200, putStatus: opts.putStatus || 200 };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    state.urls.push(req.url());
    if (p === '/api/nav/palette') {
      return route.fulfill({ json: { entries: opts.entries || [], entityJump: true }, headers: { ETag: '"v1"' } });
    }
    if (p === '/api/nav/palette/entities') {
      state.entityCalls++;
      if (state.entityHold) await state.entityHold; // a slow server: the test releases the answer (oconeco-ui#443)
      if (state.entityFail) return route.fulfill(state.entityFail);
      const on = (k) => state.types.find((t) => t.key === k).on;
      const results = [];
      if (on('Forum')) results.push({ type: 'FORUM', id: 1, title: 'Alpha forum', route: '/forums/1' });
      if (on('Comment')) results.push({ type: 'COMMENT', id: 2, title: 'Alpha comment', route: '/comments/2' });
      return route.fulfill({ json: { status: 'ok', results } });
    }
    if (p === '/api/v1/me/palette-types') {
      if (req.method() === 'GET') {
        state.getUrl = req.url();
        return state.getStatus === 200 ? route.fulfill({ json: { types: state.types } }) : route.fulfill({ status: state.getStatus, body: '' });
      }
      if (req.method() === 'PUT') {
        state.puts.push(JSON.parse(req.postData()));
        state.putUrls = (state.putUrls || []).concat(req.url());
        if (state.holdFirstPut && state.puts.length === 1) await state.holdFirstPut; // oconeco-ui#174: keep the first save in flight
        if (state.putStatus !== 200) return route.fulfill({ status: state.putStatus, body: '' });
        const body = JSON.parse(req.postData()).types;
        state.types = state.types.map((t) => ({ ...t, on: body[t.key] }));
        return route.fulfill({ json: { types: state.types } });
      }
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=' + encodeURIComponent('jump heuresis'));
  await expect(page.locator('#heuresis-dialog')).toHaveCount(1);
  return state;
}

const kind = (page, key) => page.locator('[data-search-in="' + key + '"]');

test('toggling a kind changes the next lookup with no reload, and saves the whole choice', async ({ page }, testInfo) => {
  const state = await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await expect(kind(page, 'Comment')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.type('alpha');
  await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(1);
  await kind(page, 'Comment').click();
  await expect(page.locator('#command-palette-results li[role="option"]')).toHaveCount(2);
  expect(state.puts).toEqual([{ types: { Forum: true, Comment: true, Web: false } }]);
  await expect(kind(page, 'Comment')).toHaveAttribute('aria-pressed', 'true');
});

test('the choice is read back from the server on the next page load', async ({ page }, testInfo) => {
  const state = await open(page, testInfo);
  state.types = state.types.map((t) => (t.key === 'Comment' ? { ...t, on: true } : t));
  await page.keyboard.press('Control+K');
  await expect(kind(page, 'Comment')).toHaveAttribute('aria-pressed', 'true');
});

test('the Web row shows only while Web is on, opens Discover with the text, and never reaches an engine', async ({ page }, testInfo) => {
  const all = [];
  page.on('request', (r) => all.push(r.url())); // every request the page makes, routed or not
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(page.locator('[data-web-handoff]')).toHaveCount(0);
  await kind(page, 'Web').click();
  const row = page.locator('[data-web-handoff]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Search the web in Discover');
  await page.keyboard.press('Control+K'); // closes
  expect(all.filter((u) => /^https?:/.test(u) || /brave|\/discover|query\/omnibar/.test(u))).toEqual([]);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(page.locator('[data-web-handoff]')).toHaveCount(1);
  await kind(page, 'Web').click();
  await expect(page.locator('[data-web-handoff]')).toHaveCount(0);
});

test('the Web row carries the typed text to Discover', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.route('**/discover?**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>discover</title>' }));
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha beta');
  await kind(page, 'Web').click();
  const nav = page.waitForRequest((r) => /\/discover\?q=/.test(r.url()));
  await page.locator('[data-web-handoff]').click();
  expect(new URL((await nav).url()).searchParams.get('q')).toBe('alpha beta');
});

test('the row is keyboard reachable: Alt+Down focuses it and Space toggles', async ({ page }, testInfo) => {
  const state = await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await expect(kind(page, 'Forum')).toBeVisible();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(kind(page, 'Forum')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(kind(page, 'Comment')).toHaveAttribute('aria-pressed', 'true');
  await expect(kind(page, 'Comment')).toBeFocused();
  expect(state.puts.length).toBe(1);
});

test('the row stays on Places, and is hidden for a caller with no person (API key, 403)', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await expect(page.locator('.heuresis-searchin')).toBeVisible();
  await page.locator('[data-heuresis-tab="places"]').click(); // Places: the per-kind chips stay (#232)
  await expect(page.locator('.heuresis-searchin')).toBeVisible();
  await page.unrouteAll();
  await open(page, testInfo, { getStatus: 403 });
  await page.keyboard.press('Control+K');
  await expect(page.locator('#heuresis-input')).toBeFocused();
  await expect(page.locator('.heuresis-searchin')).toBeHidden();
});

test('a GUEST (save refused with 403) gets the choice put back and the row disabled', async ({ page }, testInfo) => {
  await open(page, testInfo, { putStatus: 403 });
  await page.keyboard.press('Control+K');
  await kind(page, 'Comment').click();
  await expect(kind(page, 'Comment')).toBeDisabled();
  await expect(kind(page, 'Comment')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.heuresis-searchin-note')).toContainText('Sign in');
});

test('the Web switch is hidden on the Places tab and shown on All (#175)', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await expect(kind(page, 'Web')).toBeVisible();
  await page.locator('[role="tab"]', { hasText: 'Places' }).click();
  await expect(kind(page, 'Forum')).toBeVisible();
  await expect(kind(page, 'Web')).toBeHidden();
  await page.locator('[role="tab"]', { hasText: 'All' }).click();
  await expect(kind(page, 'Web')).toBeVisible();
});

test('two quick toggles save one at a time and the server ends on the newest choice (oconeco-ui#174)', async ({ page }, testInfo) => {
  const state = await open(page, testInfo);
  let release;
  state.holdFirstPut = new Promise((r) => { release = r; });
  await page.keyboard.press('Control+K');
  await kind(page, 'Comment').click();
  await expect.poll(() => state.puts.length).toBe(1);
  await kind(page, 'Web').click(); // the first save is still unanswered
  await page.waitForTimeout(300);
  expect(state.puts).toHaveLength(1); // the second save waits for the first answer
  release();
  await expect.poll(() => state.puts.length).toBe(2);
  expect(state.puts[1]).toEqual({ types: { Forum: true, Comment: true, Web: true } });
  await expect.poll(() => state.types.map((t) => t.on)).toEqual([true, true, true]);
  await expect(kind(page, 'Comment')).toHaveAttribute('aria-pressed', 'true');
  await expect(kind(page, 'Web')).toHaveAttribute('aria-pressed', 'true');
});

// --- oconeco-ui#412: Pages & commands, short matches, failure line, All / None / Invert ---

const options = (page) => page.locator('#command-palette-results li[role="option"]');
const bulk = (page, a) => page.locator('[data-search-in-bulk="' + a + '"]');

test('Pages & commands shows first only when the API returns it, and every call asks for it', async ({ page }, testInfo) => {
  const state = await open(page, testInfo, { pages: true });
  await page.keyboard.press('Control+K');
  await expect(page.locator('[data-search-in]').first()).toHaveAttribute('data-search-in', 'Pages');
  await expect(kind(page, 'Pages')).toHaveText('Pages & commands');
  await kind(page, 'Forum').click();
  await expect.poll(() => state.puts.length).toBe(1);
  expect(new URL(state.getUrl).searchParams.get('pages')).toBe('true');
  expect(new URL(state.putUrls[0]).searchParams.get('pages')).toBe('true');
  expect(state.puts[0].types.Pages).toBe(true);
  await page.unrouteAll();
  await open(page, testInfo); // an app whose API has no Pages kind: no toggle
  await page.keyboard.press('Control+K');
  await expect(kind(page, 'Forum')).toBeVisible();
  await expect(kind(page, 'Pages')).toHaveCount(0);
});

test('Pages off lists no screens, None then Forum lists only forums, and the choice needs no extra lookup', async ({ page }, testInfo) => {
  const state = await open(page, testInfo, { pages: true, entries: ENTRIES });
  await page.keyboard.press('Control+K');
  await page.keyboard.type('ui');
  await expect(options(page).filter({ hasText: 'UI Kit' })).toHaveCount(1);
  await expect(options(page).filter({ hasText: 'App Info' })).toHaveCount(0); // "ui" is mid-word in the description only
  await bulk(page, 'none').click();
  await expect(page.locator('#command-palette-nothing-selected')).toContainText('Nothing selected to search');
  await expect(options(page).filter({ hasText: 'UI Kit' })).toHaveCount(0);
  await kind(page, 'Forum').click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('alpha');
  await expect(options(page)).toHaveCount(1);
  await expect(options(page).first()).toContainText('Alpha forum');
  await expect(page.locator('#command-palette-nothing-selected')).toHaveCount(0);
  expect(state.puts.map((b) => b.types)).toEqual([
    { Pages: false, Forum: false, Comment: false, Web: false },
    { Pages: false, Forum: true, Comment: false, Web: false },
  ]);
});

test('All, None and Invert each make one save, skip Web in All and Invert, and are keyboard operable', async ({ page }, testInfo) => {
  const state = await open(page, testInfo, { pages: true });
  await page.keyboard.press('Control+K');
  await kind(page, 'Web').click();
  await expect.poll(() => state.puts.length).toBe(1);
  await bulk(page, 'all').click();
  await expect.poll(() => state.puts.length).toBe(2);
  expect(state.puts[1].types).toEqual({ Pages: true, Forum: true, Comment: true, Web: true }); // Web stayed as it was
  await bulk(page, 'invert').click();
  await expect.poll(() => state.puts.length).toBe(3);
  expect(state.puts[2].types).toEqual({ Pages: false, Forum: false, Comment: false, Web: true });
  await bulk(page, 'none').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => state.puts.length).toBe(4);
  expect(state.puts[3].types).toEqual({ Pages: false, Forum: false, Comment: false, Web: false });
  await expect(kind(page, 'Forum')).toHaveAttribute('aria-pressed', 'false');
});

test('All, None and Invert are disabled for a guest, like the toggles', async ({ page }, testInfo) => {
  await open(page, testInfo, { putStatus: 403 });
  await page.keyboard.press('Control+K');
  await kind(page, 'Comment').click();
  for (const a of ['all', 'none', 'invert']) await expect(bulk(page, a)).toBeDisabled();
});

test('a failed lookup is an error line at the top naming the kinds, and Try again re-runs it without retyping', async ({ page }, testInfo) => {
  const state = await open(page, testInfo, { pages: true, entries: ENTRIES, entityFail: { status: 504, body: '' } });
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  const line = page.locator('#command-palette-records-failed');
  await expect(line).not.toHaveAttribute('role', /.+/); // announced through the always-present live region instead (#432)
  await expect(line).toContainText('✕');
  await expect(line).toContainText('Couldn’t search forums: the search server didn’t answer in time.');
  await expect(page.locator('#command-palette-results > li').first()).toHaveAttribute('id', 'command-palette-records-failed');
  await expect(page.locator('#command-palette-empty')).toHaveClass(/hidden/); // "No matches." would read as the answer
  state.entityFail = null;
  await page.locator('#command-palette-records-retry').click();
  await expect(line).toHaveCount(0);
  await expect(options(page).filter({ hasText: 'Alpha forum' })).toHaveCount(1);
  await expect(page.locator('#heuresis-input')).toHaveValue('alpha');
});


test('no failure line when the lookup is fine', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(options(page)).toHaveCount(1);
  await expect(page.locator('#command-palette-records-failed')).toHaveCount(0);
});

// The server's `failures` field: [{type, reason: off|timeout|down, fallback?}] (EntityJumpPaletteService).
test('a partial answer names the failed kind from `failures`, with the label from the Search in row', async ({ page }, testInfo) => {
  await open(page, testInfo, { entityFail: { json: { status: 'partial', results: [], failures: [{ type: 'Comment', reason: 'timeout' }] } } });
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(page.locator('#command-palette-records-failed')).toContainText('Some results are missing: couldn’t search comments: the search server didn’t answer in time.');
});

test('a kind matched by name only is not reported as unsearched', async ({ page }, testInfo) => {
  await open(page, testInfo, { entityFail: { json: { status: 'partial', results: [], failures: [{ type: 'Forum', reason: 'down', fallback: true }] } } });
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  const line = page.locator('#command-palette-records-failed');
  await expect(line).toContainText('Forums were matched by name only.');
  await expect(line).not.toContainText('couldn’t search');
});

test('an unavailable answer with `failures` prefers the server’s kinds and reason over the status wording', async ({ page }, testInfo) => {
  await open(page, testInfo, { entityFail: { json: { status: 'unavailable', failures: [{ type: 'Forum', reason: 'off' }] } } });
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(page.locator('#command-palette-records-failed')).toContainText('Couldn’t search forums: search isn’t turned on for it.');
});

test('an unavailable answer without `failures` keeps the generic wording', async ({ page }, testInfo) => {
  await open(page, testInfo, { entityFail: { json: { status: 'unavailable' } } });
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(page.locator('#command-palette-records-failed')).toContainText('Couldn’t search forums: the search server had a problem.');
});

for (const [name, status] of [['refused with 403', 403], ['failing with 500', 500]]) {
  test('Pages off with the save ' + name + ' brings the screens back without retyping', async ({ page }, testInfo) => {
    await open(page, testInfo, { pages: true, entries: ENTRIES, putStatus: status });
    await page.keyboard.press('Control+K');
    await page.keyboard.type('ui');
    await expect(options(page).filter({ hasText: 'UI Kit' })).toHaveCount(1);
    await kind(page, 'Pages').click();
    await expect.poll(async () => (await kind(page, 'Pages').getAttribute('aria-pressed'))).toBe('true'); // put back
    await expect(options(page).filter({ hasText: 'UI Kit' })).toHaveCount(1);
    await expect(page.locator('#command-palette-nothing-selected')).toHaveCount(0);
    await expect(page.locator('#heuresis-input')).toHaveValue('ui');
  });
}

test('a failed save of None brings the screens back and drops "Nothing selected"', async ({ page }, testInfo) => {
  await open(page, testInfo, { pages: true, entries: ENTRIES, putStatus: 500 });
  await page.keyboard.press('Control+K');
  await page.keyboard.type('ui');
  await bulk(page, 'none').click();
  await expect(page.locator('#search-in-note, [data-search-in-note]')).toContainText('Could not save. Try again.');
  await expect(page.locator('#command-palette-nothing-selected')).toHaveCount(0);
  await expect(options(page).filter({ hasText: 'UI Kit' })).toHaveCount(1);
});

test('turning a record kind on refreshes the record rows once the save lands, without retyping', async ({ page }, testInfo) => {
  const state = await open(page, testInfo);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(options(page).filter({ hasText: 'Alpha forum' })).toHaveCount(1);
  await expect(options(page).filter({ hasText: 'Alpha comment' })).toHaveCount(0);
  const calls = state.entityCalls;
  await kind(page, 'Comment').click();
  await expect(options(page).filter({ hasText: 'Alpha comment' })).toHaveCount(1);
  expect(state.entityCalls).toBeGreaterThan(calls);
  await expect(page.locator('#heuresis-input')).toHaveValue('alpha');
});

// Issue #432: a live region that appears together with its text is often not announced, so the failure text goes
// into one region that is always in the page; it is empty again after a good lookup.
test('the always-present live region holds the failure text, and is empty again after a good lookup', async ({ page }, testInfo) => {
  const state = await open(page, testInfo, { pages: true, entries: ENTRIES });
  const live = page.locator('#command-palette-failure-live');
  await expect(live).toHaveAttribute('role', 'status');
  await expect(live).toHaveCount(1);
  await expect(live).toBeEmpty(); // present before any failure
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(options(page)).toHaveCount(1);
  await expect(live).toBeEmpty();
  state.entityFail = { status: 504, body: '' };
  await page.locator('#heuresis-input').fill('alphb');
  await expect(live).toContainText('Error: Couldn’t search forums: the search server didn’t answer in time.');
  await expect(page.locator('#command-palette-records-failed')).not.toHaveAttribute('role', /.+/);
  state.entityFail = null;
  await page.locator('#command-palette-records-retry').click();
  await expect(page.locator('#command-palette-records-failed')).toHaveCount(0);
  await expect(live).toBeEmpty();
});

test('All, None and Invert carry no native title', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  for (const a of ['all', 'none', 'invert']) {
    await expect(bulk(page, a)).not.toHaveAttribute('title', /.*/);
    await expect(bulk(page, a)).toHaveAttribute('data-hover-card-trigger', /heuresis-searchin-bulk-card-/);
  }
});

// Issue #443 (leftover of #447): closing the palette empties the live region, and a re-render keeps it as it was.
test('closing the palette empties the failure live region', async ({ page }, testInfo) => {
  await open(page, testInfo, { pages: true, entries: ENTRIES, entityFail: { status: 504, body: '' } });
  const live = page.locator('#command-palette-failure-live');
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  await expect(live).toContainText('Error:');
  await page.keyboard.press('Escape');
  await expect(page.locator('#heuresis-input')).toBeHidden();
  await expect(live).toBeEmpty();
});

test('the explanation on All, None and Invert opens on hover and on keyboard focus', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.keyboard.press('Control+K');
  for (const a of ['all', 'none', 'invert']) {
    const card = page.locator('#heuresis-searchin-bulk-card-' + a);
    await expect(card).toBeHidden();
    await bulk(page, a).hover();
    await expect(card).toBeVisible();
    await page.mouse.move(2, 2);
    await expect(card).toBeHidden();
    await bulk(page, a).focus();
    await page.keyboard.press('i'); // a focused trigger opens its card on 'i' (hover-card.js)
    await expect(card).toBeVisible();
    await page.locator('#heuresis-input').focus();
    await expect(card).toBeHidden();
  }
});
