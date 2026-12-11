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

const KINDS = () => [
  { key: 'Forum', label: 'Forums', defaultOn: true, on: true },
  { key: 'Comment', label: 'Comments', defaultOn: false, on: false },
  { key: 'Web', label: 'Web search (hand off to Discover)', defaultOn: false, on: false },
];

// Stateful stand-in for corpusminder: GET/PUT of the choice, and an entity lookup that answers by it.
async function open(page, testInfo, opts = {}) {
  const state = { types: KINDS(), puts: [], urls: [], getStatus: opts.getStatus || 200, putStatus: opts.putStatus || 200 };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    state.urls.push(req.url());
    if (p === '/api/nav/palette') {
      return route.fulfill({ json: { entries: [], entityJump: true }, headers: { ETag: '"v1"' } });
    }
    if (p === '/api/nav/palette/entities') {
      const on = (k) => state.types.find((t) => t.key === k).on;
      const results = [];
      if (on('Forum')) results.push({ type: 'FORUM', id: 1, title: 'Alpha forum', route: '/forums/1' });
      if (on('Comment')) results.push({ type: 'COMMENT', id: 2, title: 'Alpha comment', route: '/comments/2' });
      return route.fulfill({ json: { status: 'ok', results } });
    }
    if (p === '/api/v1/me/palette-types') {
      if (req.method() === 'GET') {
        return state.getStatus === 200 ? route.fulfill({ json: { types: state.types } }) : route.fulfill({ status: state.getStatus, body: '' });
      }
      if (req.method() === 'PUT') {
        state.puts.push(JSON.parse(req.postData()));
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
  await page.keyboard.press('Alt+ArrowRight'); // Places: the per-kind chips stay (#232)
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
