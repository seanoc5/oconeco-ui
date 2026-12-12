const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// One-line rows (UI policy §5 "Full by default; rows are one line", TableModelBuilder.oneLineRows()).
test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.goto(fixtureUrl('table-one-line.html', testInfo));
  const want = testInfo.project.name === 'firefox' ? '2.0.11' : testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
  await expect(page.locator('#long')).toHaveAttribute('data-hover-card-bound', 'true');
});

const card = (page) => page.locator('#t-clip-card');

test('a row with long text stays one line high', async ({ page }) => {
  const rowH = (await page.locator('#t-row-1').boundingBox()).height;
  const lineH = (await page.locator('#short').boundingBox()).height;
  expect(rowH).toBeLessThan(lineH * 1.6 + 8);
  expect(await page.locator('#long').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
});

test('the actions column stays inside the table', async ({ page }) => {
  const table = await page.locator('#t').boundingBox();
  const actions = await page.locator('#actions').boundingBox();
  expect(actions.x + actions.width).toBeLessThanOrEqual(table.x + table.width + 0.5);
  expect(table.width).toBeLessThanOrEqual(900.5);
});

test('hovering a cut-off cell shows its text; a short cell shows nothing', async ({ page }) => {
  await page.locator('#short').hover();
  await page.waitForTimeout(700);
  await expect(card(page)).toBeHidden();

  await page.locator('#long').hover();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toContainText('so it must be cut off with an ellipsis');

  await page.mouse.move(890, 400);
  await expect(card(page)).toBeHidden();
});

test('very long text is capped at about 400 characters', async ({ page }) => {
  await page.locator('#huge').hover();
  await expect(card(page)).toBeVisible();
  const text = await card(page).textContent();
  expect(text.length).toBeLessThanOrEqual(401);
  expect(text.endsWith('…')).toBe(true);
});

test('i on a focused row opens its first cut-off cell', async ({ page }) => {
  await page.locator('#t-row-1').focus();
  await page.keyboard.press('i');
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toContainText('A very long title');
});

test('a cell that stacks lines (<br/>) stays one line and shows both parts on hover', async ({ page }) => {
  const rowH = (await page.locator('#t-row-3').boundingBox()).height;
  const plainRowH = (await page.locator('#t-row-2').boundingBox()).height;
  expect(rowH).toBeCloseTo(plainRowH, 0);
  await page.locator('#stacked').hover();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toHaveText('Topic A · Forum B');
});

test('a cell with stacked block children stays one line without showing the second block', async ({ page }) => {
  const rowH = (await page.locator('#t-row-5').boundingBox()).height;
  const plainRowH = (await page.locator('#t-row-2').boundingBox()).height;
  expect(rowH).toBeCloseTo(plainRowH, 0);
  const m = await page.evaluate(() => {
    const wrap = document.getElementById('stacked-blocks');
    const wrapRect = wrap.getBoundingClientRect();
    const block2Rect = document.getElementById('block-2').getBoundingClientRect();
    return {
      block2Top: block2Rect.top,
      wrapBottom: wrapRect.bottom,
      scrollHeight: wrap.scrollHeight,
      clientHeight: wrap.clientHeight,
    };
  });
  expect(m.block2Top).toBeGreaterThanOrEqual(m.wrapBottom);
  expect(m.scrollHeight).toBeGreaterThan(m.clientHeight + 1);
  await page.locator('#stacked-blocks').hover();
  await expect(card(page)).toBeVisible();
  await expect(card(page)).toHaveText('First block Second block');
});

test('inline badges (.badge, .ui-badge) and .type-chip chips keep all four borders unclipped in one-line cells', async ({ page }) => {
  const badgeRowH = (await page.locator('#t-row-4').boundingBox()).height;
  const plainRowH = (await page.locator('#t-row-2').boundingBox()).height;
  expect(badgeRowH).toBeCloseTo(plainRowH, 0);

  const pairs = [
    ['wrap-badge-primary', 'td-badge-primary', 'badge-primary'],
    ['wrap-badge-cell', 'td-badge-cell', 'badge-nlp'],
    ['wrap-badge-cell', 'td-badge-cell', 'ui-badge-ok'],
    ['wrap-chip-cell', 'td-chip-cell', 'chip-corpus'],
    ['wrap-chip-cell', 'td-chip-cell', 'chip-document'],
  ];

  for (const [wrapId, tdId, badgeId] of pairs) {
    const m = await page.evaluate(([wId, cId, bId]) => {
      const wrapper = document.getElementById(wId);
      const td = document.getElementById(cId);
      const badge = document.getElementById(bId);
      const wrapperRect = wrapper.getBoundingClientRect();
      const tdRect = td.getBoundingClientRect();
      const badgeRect = badge.getBoundingClientRect();
      const cs = getComputedStyle(badge);
      return {
        badgeRect: { top: badgeRect.top, bottom: badgeRect.bottom, left: badgeRect.left, right: badgeRect.right },
        wrapperRect: { top: wrapperRect.top, bottom: wrapperRect.bottom, left: wrapperRect.left, right: wrapperRect.right },
        tdRect: { top: tdRect.top, bottom: tdRect.bottom },
        scrollHeight: wrapper.scrollHeight,
        clientHeight: wrapper.clientHeight,
        borderTopWidth: parseFloat(cs.borderTopWidth),
        borderBottomWidth: parseFloat(cs.borderBottomWidth),
        borderLeftWidth: parseFloat(cs.borderLeftWidth),
        borderRightWidth: parseFloat(cs.borderRightWidth),
      };
    }, [wrapId, tdId, badgeId]);

    expect(m.borderTopWidth, `${badgeId} top border`).toBeGreaterThanOrEqual(1);
    expect(m.borderBottomWidth, `${badgeId} bottom border`).toBeGreaterThanOrEqual(1);
    expect(m.borderLeftWidth, `${badgeId} left border`).toBeGreaterThanOrEqual(1);
    expect(m.borderRightWidth, `${badgeId} right border`).toBeGreaterThanOrEqual(1);
    expect(m.badgeRect.top, `${badgeId} top inside wrapper`).toBeGreaterThanOrEqual(m.wrapperRect.top);
    expect(m.badgeRect.bottom, `${badgeId} bottom inside wrapper`).toBeLessThanOrEqual(m.wrapperRect.bottom);
    expect(m.badgeRect.left, `${badgeId} left inside wrapper`).toBeGreaterThanOrEqual(m.wrapperRect.left);
    expect(m.badgeRect.right, `${badgeId} right inside wrapper`).toBeLessThanOrEqual(m.wrapperRect.right);
    expect(m.badgeRect.top, `${badgeId} top inside td`).toBeGreaterThanOrEqual(m.tdRect.top);
    expect(m.badgeRect.bottom, `${badgeId} bottom inside td`).toBeLessThanOrEqual(m.tdRect.bottom);
    expect(m.scrollHeight, `${wrapId} not vertically clipped`).toBeLessThanOrEqual(m.clientHeight);
  }

  // A short cell holding bordered badges is not cut off, so hovering it must not open the clip card.
  await page.locator('#wrap-badge-cell').hover();
  await page.waitForTimeout(550);
  await expect(card(page)).toBeHidden();
});

test('oconeco/table.html keeps the leading-7 -my-1 max-h-[1lh] clip classes mirrored by the fixture', () => {
  const tpl = fs.readFileSync(
    path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/templates/oconeco/table.html'),
    'utf8'
  );
  const clips = tpl.split('\n').filter((l) => /\sdata-hover-card-clip(?![=-])/.test(l));
  expect(clips.length).toBe(2);
  for (const line of clips) {
    expect(line).toContain('leading-7 -my-1 max-h-[1lh]');
    expect(line).toContain('[tr[data-expanded=true]_&]:leading-5 [tr[data-expanded=true]_&]:my-0');
  }
});

test('the primary column takes the rest; an unsized column fits its content up to 16rem', async ({ page }) => {
  const primary = (await page.locator('#primary-th').boundingBox()).width;
  const status = (await page.locator('#status-th').boundingBox()).width;
  expect(primary).toBeGreaterThan(status);
  // 16rem of text plus the cell's 16px padding
  expect(status).toBeLessThanOrEqual(16 * 16 + 16 + 1);
  await page.locator('#status-long').hover();
  await expect(card(page)).toContainText('far longer than sixteen rem');
});
