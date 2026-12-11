// oconeco-ui#232: Flat and Grouped layouts, Load more (click, Enter, scroll), highlight kept, exact match pinned, older server.
const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

let pageErrors;
test.beforeEach(({ page }) => { pageErrors = []; page.on('pageerror', (e) => pageErrors.push(e.message)); });
test.afterEach(() => { expect(pageErrors).toEqual([]); });

// 60 places and 60 content rows for "alpha", served by limit/offset/group like the new server (#4200).
const PLACES = Array.from({ length: 60 }, (_, i) => ({ type: 'FORUM', id: 100 + i, title: 'Alpha forum ' + i, route: '/forums/' + (100 + i), group: 'PLACE' }));
const CONTENT = Array.from({ length: 60 }, (_, i) => ({ type: 'QUESTION', id: 500 + i, title: 'Alpha question ' + i, route: '/questions/' + (500 + i), group: 'CONTENT' }));

async function open(page, testInfo, opts = {}) {
  const urls = [];
  await page.route('**/api/**', (route) => {
    const u = new URL(route.request().url());
    const p = u.pathname;
    if (p === '/api/nav/palette') { return route.fulfill({ json: { entries: [], entityJump: true }, headers: { ETag: '"v1"' } }); }
    if (p === '/api/nav/palette/entities') {
      urls.push(u.search);
      if (opts.legacy) { return route.fulfill({ json: { status: 'ok', results: PLACES.slice(0, 30).map(({ group, ...r }) => r) } }); }
      // The real server (corpusminder #4200): paged only when `offset` is sent (even 0); hasMore is a map keyed by group.
      const limit = Number(u.searchParams.get('limit') || 50);
      const paged = u.searchParams.has('offset');
      const offset = Number(u.searchParams.get('offset') || 0);
      const g = u.searchParams.get('group');
      const pool = g === 'PLACE' ? PLACES : g === 'CONTENT' ? CONTENT : PLACES.flatMap((r, i) => [r, CONTENT[i]]);
      // An exact match is one of the ranked rows, first of them: it counts against limit and offset like any row
      // (EntityJumpPaletteService: candidates.drop(skip).take(limit)); it never rides on top of a full page.
      const ranked = opts.exact && (!g || g === opts.exact.group) ? [opts.exact].concat(pool) : pool;
      const rows = ranked.slice(offset, offset + limit);
      if (!paged) { return route.fulfill({ json: { status: 'ok', results: rows } }); }
      const more = offset + limit < ranked.length;
      const hasMore = g ? { [g]: more } : { PLACE: more, CONTENT: more };
      return route.fulfill({ json: { status: 'ok', results: rows, hasMore, hasMoreAny: Object.values(hasMore).some(Boolean), offset } });
    }
    if (p === '/api/v1/query/omnibar') {
      return route.fulfill({ json: { verdict: 'search', groups: [{ key: 'content', label: 'Documents', count: 1, items: [{ title: 'Alpha guide', snippet: 's', url: '/content/3', channel: 2 }] }] } });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  const state = encodeURIComponent(JSON.stringify(opts.layout ? { layout: opts.layout } : {}));
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=' + encodeURIComponent(opts.features || 'jump heuresis') + '&state=' + state);
  await expect(page.locator('#heuresis-dialog')).toHaveCount(1);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  return urls;
}

const rows = (page) => page.locator('#command-palette-results [role="option"]:not([data-load-more])');
const more = (page) => page.locator('#command-palette-results [data-load-more]');

const clickMore = (page) => more(page).first().dispatchEvent('click'); // no scrolling: scrolling it into view would itself load more

test('Flat is the default: one list of 20, no group headers, Load more appends 20', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(rows(page)).toHaveCount(20);
  await expect(page.locator('#command-palette-results .oc-group-toggle')).toHaveCount(0);
  await expect(page.locator('#heuresis-layout-flat')).toHaveAttribute('aria-pressed', 'true');
  await clickMore(page);
  await expect(rows(page)).toHaveCount(40);
});

test('Flat: Enter on the Load more row appends', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(rows(page)).toHaveCount(20);
  await page.keyboard.press('ArrowUp'); // wraps to the Load more row (scrolling it into view may already load)
  await page.keyboard.press('Enter');
  await expect.poll(() => rows(page).count()).toBeGreaterThanOrEqual(40);
});

test('Flat: the arrow highlight stays on the same row when rows are appended', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(rows(page)).toHaveCount(20);
  for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); }
  const active = () => page.locator('#heuresis-input').getAttribute('aria-activedescendant');
  const before = await active();
  expect(before).toBeTruthy();
  await clickMore(page);
  await expect(rows(page)).toHaveCount(40);
  expect(await active()).toBe(before); // still the same row
});

test('Flat: scrolling the Load more row into view loads the next page by itself', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(rows(page)).toHaveCount(20);
  await page.locator('#command-palette-results').evaluate((el) => { el.scrollTop = 0; });
  await more(page).scrollIntoViewIfNeeded();
  await expect.poll(() => rows(page).count()).toBeGreaterThanOrEqual(40);
});

test('Grouped: 5 per group to start, Places above Content, expanding one group leaves the other alone', async ({ page }, testInfo) => {
  const urls = await open(page, testInfo, { layout: 'grouped' });
  const heads = page.locator('#command-palette-results .oc-group-toggle');
  await expect(heads).toHaveCount(2);
  await expect(heads.nth(0)).toContainText('Places');
  await expect(heads.nth(1)).toContainText('Content');
  await expect(rows(page)).toHaveCount(10);
  expect(urls.some((u) => /limit=50/.test(u))).toBe(true);
  await clickMore(page); // Places
  await expect(rows(page)).toHaveCount(30); // Places 5 + 20, Content still 5
  await expect(page.locator('#command-palette-results [role="option"]', { hasText: 'Alpha question' })).toHaveCount(5);
  // the Places group's Load more reveals rows already loaded (the first request asked for 50), so no round trip yet
  await expect(page.locator('#command-palette-results [role="option"]', { hasText: 'Alpha forum' })).toHaveCount(25);
  expect(urls.every((u) => /offset=0/.test(u))).toBe(true); // every request so far was the first page, in paged mode
});

test('the layout toggle switches layouts and saves the choice', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(rows(page)).toHaveCount(20);
  await page.locator('#heuresis-layout-grouped').click();
  await expect(page.locator('#command-palette-results .oc-group-toggle')).toHaveCount(2);
  await expect(page.locator('#heuresis-layout-grouped')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#heuresis-layout-flat').click();
  await expect(page.locator('#command-palette-results .oc-group-toggle')).toHaveCount(0);
});

test('an exact id match is pinned on top in both layouts', async ({ page }, testInfo) => {
  const exact = { type: 'ITEM', id: 850, title: 'Exact 850a', route: '/items/850', exact: true, group: 'CONTENT' };
  await open(page, testInfo, { exact });
  await expect(rows(page).first()).toContainText('Exact 850a');
  await page.locator('#heuresis-layout-grouped').click();
  await expect(rows(page).first()).toContainText('Exact 850a');
});

test('Flat: with an exact match on page one, Load more continues with the next row (none skipped, none repeated)', async ({ page }, testInfo) => {
  const exact = { type: 'ITEM', id: 850, title: 'Exact 850a', route: '/items/850', exact: true, group: 'CONTENT' };
  const urls = await open(page, testInfo, { exact });
  await expect(rows(page)).toHaveCount(20);
  await clickMore(page);
  await expect(rows(page)).toHaveCount(40);
  const titles = (await rows(page).allInnerTexts()).map((t) => t.trim());
  const expected = PLACES.flatMap((r, i) => [r, CONTENT[i]]).slice(0, 39).map((r) => r.title);
  expected.unshift(exact.title);
  expected.forEach((title, i) => expect(titles[i]).toContain(title));
  // the server counted the pinned row, so page two starts at the number of rows page one held
  expect(urls.some((u) => /offset=20(&|$)/.test(u))).toBe(true);
});

test('an older server (no group, no paging): rows still show and Load more is hidden', async ({ page }, testInfo) => {
  await open(page, testInfo, { legacy: true });
  await expect(rows(page)).toHaveCount(20);
  await clickMore(page); // the 10 rows already loaded but hidden
  await expect(rows(page)).toHaveCount(30);
  await expect(more(page)).toHaveCount(0);
});

test('Content tab: Load more adds content records under the search rows and the rows keep their own targets', async ({ page }, testInfo) => {
  const urls = await open(page, testInfo, { features: 'search jump heuresis' });
  await page.locator('[data-heuresis-tab="content"]').click();
  await expect(page.locator('#command-palette-results')).toContainText('Alpha guide');
  await expect(page.locator('#command-palette-results')).toContainText('Alpha question 0');
  await expect(page.locator('#command-palette-results')).not.toContainText('Alpha forum');
  await clickMore(page);
  await expect(page.locator('#command-palette-results')).toContainText('Alpha question 25');
  expect(urls.some((u) => /group=CONTENT/.test(u))).toBe(true);
  // every row still opens what it shows: the href-less rows carry their own title, in the order drawn
  const titles = await rows(page).allInnerTexts();
  expect(titles[0]).toContain('Alpha guide');
  expect(titles.filter((t) => t.includes('Alpha guide'))).toHaveLength(1);
});

const openTab = async (page, id) => { await page.locator('[data-heuresis-tab="' + id + '"]').click(); };

async function highlightRow(page, text) {
  const active = () => page.locator('#heuresis-input').getAttribute('aria-activedescendant').then((id) => id ? page.locator('#' + id).innerText() : '');
  for (let i = 0; i < 80; i++) {
    if ((await active()).includes(text)) { return; }
    await page.keyboard.press('ArrowDown');
  }
  throw new Error('never highlighted ' + text);
}

async function contentWithMore(page, testInfo) {
  await open(page, testInfo, { features: 'search jump heuresis' });
  await openTab(page, 'content');
  await expect(page.locator('#command-palette-results')).toContainText('Alpha question 0');
  await clickMore(page);
  await expect(page.locator('#command-palette-results')).toContainText('Alpha question 25');
}

test('Content tab: Enter on a row revealed by Load more opens that row', async ({ page }, testInfo) => {
  await contentWithMore(page, testInfo);
  await highlightRow(page, 'Alpha question 25');
  const nav = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes('/questions/'));
  await page.keyboard.press('Enter');
  expect(new URL((await nav).url()).pathname).toBe('/questions/525');
});

test('Content tab: clicking a row revealed by Load more opens that row', async ({ page }, testInfo) => {
  await contentWithMore(page, testInfo);
  const nav = page.waitForRequest((r) => r.isNavigationRequest() && r.url().includes('/questions/'));
  await page.locator('#command-palette-results [role="option"]', { hasText: 'Alpha question 25' }).click();
  expect(new URL((await nav).url()).pathname).toBe('/questions/525');
});

test('Places tab: every request names group=PLACE, and Flat Load more follows the PLACE flag', async ({ page }, testInfo) => {
  const urls = await open(page, testInfo, { features: 'search jump heuresis' });
  await openTab(page, 'places');
  await expect(page.locator('#command-palette-results [role="option"]', { hasText: 'Alpha forum 0' })).toHaveCount(1);
  await expect(page.locator('#command-palette-results')).not.toContainText('Alpha question');
  const first = urls.filter((u) => /offset=0/.test(u)).pop();
  expect(first).toMatch(/group=PLACE/);
  await expect(rows(page)).toHaveCount(20);
  await clickMore(page); // rows 21-40 are not loaded yet: the page is 20, so this asks the server
  await expect(rows(page)).toHaveCount(40);
  await clickMore(page);
  await expect(rows(page)).toHaveCount(60);
  await expect(more(page)).toHaveCount(0); // 60 places, hasMore.PLACE false: no dead Load more
  const placesOnly = urls.slice(urls.findIndex((u) => /group=PLACE/.test(u)));
  expect(placesOnly.length).toBeGreaterThan(0);
  expect(placesOnly.every((u) => /group=PLACE/.test(u))).toBe(true);
});
