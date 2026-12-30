// Decision card and desk hierarchy (oconeco-ui#323): the static kit page ui-kit/decision-card.html.
// Checks: all five card states render; reasons and AI verdict are shown on open cards (no "decide first"
// step); long titles wrap at phone width with no sideways scroll; text contrast in a light and a dark theme;
// and the keyboard answer -> next card -> undo flow through keymap.js.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { pathToFileURL } = require('url');

const KIT = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/ui-kit/decision-card.html');
const TINYKEYS = path.resolve(__dirname, '../node_modules/tinykeys/dist/tinykeys.umd.js');
const url = (theme) => pathToFileURL(KIT).href + (theme ? '?theme=' + theme : '');

const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const rgb = (s) => s.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);

let pageErrors;
test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.addInitScript({ path: TINYKEYS });
});
test.afterEach(() => { expect(pageErrors).toEqual([]); });

test('every card state is shown, and open cards carry reasons and the AI verdict up front', async ({ page }) => {
  await page.goto(url());
  for (const s of ['open', 'answered', 'acted', 'finished', 'snoozed']) {
    expect(await page.locator('.dc[data-state="' + s + '"]').count(), s).toBeGreaterThan(0);
  }
  const open = page.locator('#desk .dc[data-state="open"]').first();
  await expect(open.locator('.dc-why dt', { hasText: 'AI verdict' })).toBeVisible();
  await expect(open.locator('.dc-why dt', { hasText: 'Why it came up' })).toBeVisible();
  await expect(open.locator('.dc-default')).toContainText('If nobody answers');
  await expect(open.locator('.dc-evidence a')).toHaveCount(1);
  // exactly one recommended option, and it says so in words
  await expect(open.locator('.dc-opt[data-recommended]')).toHaveCount(1);
  await expect(open.locator('.dc-opt[data-recommended] small')).toHaveText('Recommended');
  // desk order: decisions, ready to merge, what changed; folded details last
  const heads = await page.locator('#desk .dd-sec > h2, #desk .dd-fold > summary').allInnerTexts();
  expect(heads.map((h) => h.split('\n')[0].trim().split(/\s{2,}| (?=\d)/)[0])[0]).toMatch(/^Decisions/);
  const order = ['Decisions', 'Ready to merge', 'What changed since your last visit', 'In-flight work', 'Health', 'Raw events'];
  const text = await page.locator('#desk').innerText();
  const idx = order.map((o) => text.indexOf(o));
  expect(idx.every((i) => i >= 0)).toBe(true);
  expect([...idx].sort((a, b) => a - b)).toEqual(idx);
  // the three folded sections start closed
  expect(await page.locator('#desk .dd-fold[open]').count()).toBe(0);
  // no title= tooltips
  expect(await page.locator('[title]').count()).toBe(0);
});

test('phone width: long title wraps in full and the page does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto(url());
  const m = await page.evaluate(() => {
    const t = document.querySelector('#dc-3-t');
    const r = t.getBoundingClientRect();
    return {
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
      titleRight: r.right, titleLines: Math.round(r.height / parseFloat(getComputedStyle(t).lineHeight)),
      overflow: getComputedStyle(t).textOverflow, ws: getComputedStyle(t).whiteSpace,
    };
  });
  expect(m.sw).toBeLessThanOrEqual(m.cw);
  expect(m.titleRight).toBeLessThanOrEqual(375);
  expect(m.titleLines).toBeGreaterThan(2);
  expect(m.overflow).toBe('clip');
  expect(m.ws).toBe('normal');
  const btn = await page.locator('#dc-1 .dc-opt').first().boundingBox();
  expect(btn.height).toBeGreaterThanOrEqual(44);
});

for (const theme of ['charcoal', 'night']) {
  test('contrast in theme ' + theme + ': title 7:1, meta 4.5:1, recommended button 4.5:1', async ({ page }) => {
    await page.goto(url(theme));
    const c = await page.evaluate(() => {
      const cs = (el, p) => getComputedStyle(el)[p];
      const card = document.querySelector('#dc-1');
      const rec = card.querySelector('.dc-opt[data-recommended]');
      const age = card.querySelector('.dc-age');
      const dt = card.querySelector('.dc-why dt');
      return {
        surface: cs(card, 'backgroundColor'), title: cs(card.querySelector('.dc-title'), 'color'),
        age: cs(age, 'color'), recBg: cs(rec, 'backgroundColor'), recInk: cs(rec, 'color'),
        band: cs(dt, 'backgroundColor'), label: cs(dt, 'color'),
        risk: cs(card.querySelector('.dc-risk b'), 'color'),
        theme: document.documentElement.getAttribute('data-theme'),
      };
    });
    expect(c.theme).toBe(theme);
    expect(ratio(rgb(c.title), rgb(c.surface))).toBeGreaterThanOrEqual(7);
    expect(ratio(rgb(c.age), rgb(c.surface))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(rgb(c.recInk), rgb(c.recBg))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(rgb(c.label), rgb(c.band))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(rgb(c.risk), rgb(c.surface))).toBeGreaterThanOrEqual(4.5);
  });
}

test('keyboard: 1 answers, focus moves to the next open card, u undoes', async ({ page }) => {
  await page.goto(url());
  await page.locator('#dc-1').focus();
  await page.keyboard.press('1');
  await expect(page.locator('#dc-1')).toHaveAttribute('data-state', 'answered');
  await expect(page.locator('#dc-1 .dc-result')).toContainText('You chose Merge');
  await expect(page.locator('#dc-2')).toBeFocused();
  await expect(page.locator('#dec-count')).toHaveText('3 cards, 2 open');
  await expect(page.locator('#dd-bar')).toBeVisible();
  await page.keyboard.press('u');
  await expect(page.locator('#dc-1')).toHaveAttribute('data-state', 'open');
  await expect(page.locator('#dc-1')).toBeFocused();
  await expect(page.locator('#dec-count')).toHaveText('3 cards, 3 open');
});

test('keyboard: j/k move between open cards and s snoozes', async ({ page }) => {
  await page.goto(url());
  await page.locator('#dc-1').focus();
  await page.keyboard.press('j');
  await expect(page.locator('#dc-2')).toBeFocused();
  await page.keyboard.press('k');
  await expect(page.locator('#dc-1')).toBeFocused();
  await page.keyboard.press('s');
  await expect(page.locator('#dc-1')).toHaveAttribute('data-state', 'snoozed');
  await expect(page.locator('#dc-2')).toBeFocused();
});

test('undo reverts the card whose button was clicked, not the latest answer', async ({ page }) => {
  await page.goto(url());
  await page.locator('#dc-1').focus();
  await page.keyboard.press('1');
  await page.keyboard.press('1');
  await expect(page.locator('#dc-1')).toHaveAttribute('data-state', 'answered');
  await expect(page.locator('#dc-2')).toHaveAttribute('data-state', 'answered');
  await page.locator('#dc-1 [data-undo]').click();
  await expect(page.locator('#dc-1')).toHaveAttribute('data-state', 'open');
  await expect(page.locator('#dc-2')).toHaveAttribute('data-state', 'answered');
  await expect(page.locator('#dec-count')).toHaveText('3 cards, 2 open');
});

test('answered cards shrink to title and result line; Undo brings the reasons back', async ({ page }) => {
  await page.goto(url());
  // static sample carries the full markup, so the CSS (not missing markup) is what hides it
  const s2 = page.locator('#dc-s2');
  expect(await s2.locator('.dc-bg, .dc-why').count()).toBe(2);
  await expect(s2.locator('.dc-bg')).toBeHidden();
  await expect(s2.locator('.dc-why')).toBeHidden();
  await expect(s2.locator('.dc-options')).toBeHidden();
  await expect(s2.locator('.dc-result')).toBeVisible();
  // live answer: same shrink, and Undo restores reasons
  await page.locator('#dc-1').focus();
  await page.keyboard.press('1');
  await expect(page.locator('#dc-1')).toHaveAttribute('data-state', 'answered');
  await expect(page.locator('#dc-1 .dc-bg')).toBeHidden();
  await expect(page.locator('#dc-1 .dc-why')).toBeHidden();
  await page.locator('#dc-1 [data-undo]').click();
  await expect(page.locator('#dc-1 .dc-bg')).toBeVisible();
  await expect(page.locator('#dc-1 .dc-why')).toBeVisible();
  // Undo on the static sample card returns it to open with reasons and options
  await s2.locator('[data-undo]').click();
  await expect(s2).toHaveAttribute('data-state', 'open');
  await expect(s2.locator('.dc-why')).toBeVisible();
  await expect(s2.locator('.dc-options')).toBeVisible();
  await expect(s2.locator('.dc-result')).toHaveCount(0);
});

test('"Every card state" buttons work: close, still needs an answer, Wake', async ({ page }) => {
  await page.goto(url());
  const s4 = page.locator('#dc-s4');
  await s4.locator('[data-close]').click();
  await expect(s4).toHaveAttribute('data-state', 'acted');
  await expect(s4.locator('.dc-result')).toContainText('Closed');
  await expect(s4.locator('.dc-why')).toBeHidden();
  await expect(s4.locator('.dc-options')).toBeHidden();

  await page.goto(url());
  const s4b = page.locator('#dc-s4');
  await s4b.locator('[data-reopen]').click();
  await expect(s4b).toHaveAttribute('data-state', 'open');
  await expect(s4b.locator('.dc-state')).toHaveText('Needs you');

  const s5 = page.locator('#dc-s5');
  await s5.locator('[data-wake]').click();
  await expect(s5).toHaveAttribute('data-state', 'open');
  await expect(s5.locator('.dc-result')).toHaveCount(0);
  // the desk's own count is untouched by cards outside it
  await expect(page.locator('#dec-count')).toHaveText('3 cards, 3 open');
});
