// oconeco-ui#234: record-kind chips (tokens, family shapes, neutral unknown) and their use in the command palette.
const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

const PLACES = ['forum', 'corpus', 'topic', 'hierarchy', 'desk', 'collection', 'vocabulary', 'screen'];
const CONTENT = ['document', 'question', 'answer', 'comment', 'item', 'concept', 'term', 'web'];

test('every kind chip takes its own --kind-* colour in every theme, and the families differ in shape', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('type-chip.html', testInfo));
  for (const theme of ['charcoal', 'night', 'high-contrast']) {
    const sec = page.locator('section[data-theme="' + theme + '"]');
    const seen = new Set();
    for (const kind of PLACES.concat(CONTENT)) {
      const chip = sec.locator('div').nth(0).locator('.type-chip[data-kind="' + kind + '"]').or(sec.locator('div').nth(1).locator('.type-chip[data-kind="' + kind + '"]'));
      const r = await chip.first().evaluate((el, k) => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--kind-' + k + ')';
        el.parentNode.appendChild(probe);
        const want = getComputedStyle(probe).color;
        probe.remove();
        const cs = getComputedStyle(el);
        return { color: cs.color, want, radius: cs.borderTopLeftRadius, edge: cs.borderTopStyle, hasIcon: !!el.querySelector('svg'), text: el.textContent.trim() };
      }, kind);
      expect(r.color, theme + ' ' + kind).toBe(r.want);
      expect(r.edge).toBe('solid');
      expect(r.hasIcon).toBe(true);
      expect(r.text.length).toBeGreaterThan(0);
      seen.add(r.color);
      expect(parseFloat(r.radius) > 8, theme + ' ' + kind + ' pill?').toBe(CONTENT.includes(kind));
    }
    expect(seen.size, theme + ' colours are all different').toBe(16);
  }
});

test('an unknown kind is a neutral dashed chip with its raw name', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('type-chip.html', testInfo));
  const chip = page.locator('section[data-theme="charcoal"] .type-chip:not([data-kind])');
  await expect(chip).toHaveCount(1);
  await expect(chip).toHaveText('Podcast');
  await expect(chip).toHaveAttribute('data-family', 'neutral');
  expect(await chip.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('dashed');
});

test('an icon-only chip is aria-hidden when silent and reads its label otherwise', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('type-chip.html', testInfo));
  const r = await page.evaluate(() => {
    const loud = OconecoTypeChip.chip('forum', { iconOnly: true });
    const quiet = OconecoTypeChip.chip('forum', { iconOnly: true, silent: true });
    return { loud: loud.textContent, loudHidden: loud.getAttribute('aria-hidden'), quiet: quiet.textContent, quietHidden: quiet.getAttribute('aria-hidden'), none: OconecoTypeChip.chip('zzz') };
  });
  expect(r).toEqual({ loud: 'Forum', loudHidden: null, quiet: '', quietHidden: 'true', none: null });
});

// --- the palette ---

const GROUPS = [
  { key: 'forum', label: 'Forums', count: 1, items: [{ title: 'Yoga forum', snippet: 's', url: '/f/1', channel: 2, type: 'forum' }] },
  { key: 'content', label: 'Content', count: 2, items: [
    { title: 'A question', snippet: 's', url: '/q/1', channel: 2, type: 'question' },
    { title: 'Something odd', snippet: 's', url: '/o/1', channel: 2, type: 'podcast' } ] },
  { key: 'web', label: 'Web', count: 1, items: [{ title: 'A page', snippet: 's', url: 'https://example.org/1', channel: 'full-text', domain: 'example.org' }] },
];

async function open(page, testInfo, extra) {
  await page.route('**/api/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/nav/palette') return route.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } });
    if (p === '/api/v1/query/omnibar') return route.fulfill({ json: { verdict: 'search', groups: GROUPS } });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=search' + (extra || ''));
  await page.addStyleTag({ url: new URL('../../../oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css', page.url().split('?')[0]).href });
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'charcoal'));
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  await page.keyboard.press('Control+K');
  await page.keyboard.type('#abc');
  await expect(page.locator('#command-palette-results [role="option"]')).toHaveCount(4);
}

test('palette rows of a known kind get a leading coloured icon; unknown and web-less rows are unchanged', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const rows = page.locator('#command-palette-results [role="option"]');
  const first = rows.nth(0).locator('.type-chip').first();
  await expect(first).toHaveAttribute('data-kind', 'forum');
  await expect(first).toHaveText('Forum'); // sr-only label: search rows have no other type word
  expect(await rows.nth(0).evaluate((li) => li.firstChild.classList.contains('type-chip'))).toBe(true);
  await expect(rows.nth(1).locator('.type-chip')).toHaveAttribute('data-kind', 'question');
  await expect(rows.nth(1).locator('.type-chip')).toHaveAttribute('data-family', 'content');
  await expect(rows.nth(2).locator('.type-chip')).toHaveCount(0); // "podcast" is not a kind
  await expect(rows.nth(2)).toContainText('Something odd');
  const colour = await first.evaluate((el) => getComputedStyle(el).color);
  const want = await page.evaluate(() => { const s = document.createElement('span'); s.style.color = 'var(--kind-forum)'; document.body.appendChild(s); const c = getComputedStyle(s).color; s.remove(); return c; });
  expect(colour).toBe(want);
});

// Record rows (the server's entity-jump rows, not search rows): the right-hand badge shows `context` when there is one, else `type`.
test('a record row with a context exposes its kind to assistive tech; one without does not announce it twice', async ({ page }, testInfo) => {
  await page.route('**/api/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/nav/palette') return route.fulfill({ json: { entries: [], entityJump: true }, headers: { ETag: '"v1"' } });
    if (p === '/api/nav/palette/entities') {
      return route.fulfill({ json: { status: 'ok', results: [
        { type: 'question', id: 1, title: 'With context', context: 'Yoga forum', route: '/q/1' },
        { type: 'question', id: 2, title: 'No context', route: '/q/2' } ] } });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo));
  await expect(page.locator('#command-palette-mode-chip')).not.toBeEmpty();
  await page.keyboard.press('Control+K');
  await page.keyboard.type('abc');
  const rows = page.locator('#command-palette-results [role="option"]', { hasText: /context/i });
  await expect(rows).toHaveCount(2);
  // the badge says "Yoga forum", so nothing else in the text names the kind: the icon must carry it
  const loud = rows.nth(0).locator('.type-chip');
  await expect(loud).not.toHaveAttribute('aria-hidden', 'true');
  await expect(loud).toHaveText('Question');
  // the badge says "question", so the icon stays silent instead of announcing it twice
  await expect(rows.nth(1).locator('.type-chip')).toHaveAttribute('aria-hidden', 'true');
});

test('a group whose key is a kind gets its icon and colour; the label stays the last child and collapse still works', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const toggle = (label) => page.locator('#command-palette-results .oc-group-toggle', { hasText: label });
  const forum = toggle('Forums');
  await expect(forum.locator('.type-chip')).toHaveAttribute('data-kind', 'forum');
  expect(await forum.evaluate((b) => b.style.color)).toBe('var(--kind-forum)');
  expect(await forum.evaluate((b) => b.lastChild.textContent)).toContain('Forums');
  await expect(toggle('Web').locator('.type-chip')).toHaveAttribute('data-kind', 'web');
  await expect(toggle('Content').locator('.type-chip')).toHaveCount(0); // a family group, not a kind
  await forum.click();
  await expect(forum).toHaveAttribute('aria-expanded', 'false');
  await expect(forum).toContainText('Forums (1)');
  await forum.click();
  await expect(forum).toHaveAttribute('aria-expanded', 'true');
});

test('an app alias on the input maps its own key to a kind', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => document.getElementById('command-palette-input').setAttribute('data-omnibar-kind-aliases', '{"podcast":"item"}'));
  });
  await open(page, testInfo);
  await expect(page.locator('#command-palette-results [role="option"]').nth(2).locator('.type-chip')).toHaveAttribute('data-kind', 'item');
});

test('screen rows in Flat layout and on the Places tab render the screen kind icon', async ({ page }, testInfo) => {
  await page.route('**/api/**', (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === '/api/nav/palette') {
      return route.fulfill({
        json: {
          entries: [
            { id: 's1', name: 'Alpha screen', route: '/screens/1', summary: 'Overview page', sectionName: 'Admin' },
            { id: 's2', kind: 'PAGE', name: 'Alpha page', route: '/screens/2', summary: 'Policy wire kind', sectionName: 'Admin' },
            { id: 's3', kind: 'custom_route', name: 'Alpha fallback', route: '/screens/3', summary: 'Unrecognized nav kind', sectionName: 'Admin' },
          ],
          entityJump: true,
        },
        headers: { ETag: '"v1"' },
      });
    }
    if (p === '/api/nav/palette/entities') {
      return route.fulfill({ json: { status: 'ok', results: [{ type: 'FORUM', id: 10, title: 'Alpha forum', route: '/forums/10', group: 'PLACE' }] } });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=' + encodeURIComponent('search jump heuresis'));
  await expect(page.locator('#heuresis-dialog')).toHaveCount(1);
  await page.keyboard.press('Control+K');
  await page.keyboard.type('alpha');
  for (const label of ['Alpha screen', 'Alpha page', 'Alpha fallback']) {
    const row = page.locator('#command-palette-results [role="option"]', { hasText: label });
    await expect(row).toHaveCount(1);
    const chip = row.locator('.type-chip');
    await expect(chip).toHaveAttribute('data-kind', 'screen');
    await expect(chip).toHaveAttribute('data-family', 'place');
    await expect(chip).toHaveText('Screen');
  }
  await page.locator('[data-heuresis-tab="places"]').click();
  for (const label of ['Alpha screen', 'Alpha page', 'Alpha fallback']) {
    const row = page.locator('#command-palette-results [role="option"]', { hasText: label });
    await expect(row.locator('.type-chip')).toHaveAttribute('data-kind', 'screen');
  }
});

test('with type-chip.js absent the palette renders exactly as before', async ({ page }, testInfo) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'OconecoTypeChip', { get() { return undefined; }, set() {}, configurable: true }); });
  await open(page, testInfo);
  await expect(page.locator('#command-palette-results .type-chip')).toHaveCount(0);
});
