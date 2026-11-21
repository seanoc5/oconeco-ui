const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Covers display-mode.js (oconeco-ui#4): the data-display toggle for each scope, which element a
// card-scope control reaches, the Enter guard, and the popover placement in position().

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

async function open(page, testInfo) {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.goto(fixtureUrl('display-mode.html', testInfo));
  // Record every oconeco:display-mode event with the id of the element it fired on.
  await page.evaluate(() => {
    window.__events = [];
    document.addEventListener('oconeco:display-mode', (e) => {
      window.__events.push({ on: e.target.id || e.target.tagName, detail: e.detail });
    });
  });
}
const events = (page) => page.evaluate(() => window.__events);
const attr = (page, sel) => page.locator(sel).getAttribute('data-display');

test.describe('toggle', () => {
  test('user scope sets data-display on body and fires the event', async ({ page }, testInfo) => {
    await open(page, testInfo);
    expect(await attr(page, 'body')).toBeNull();
    await page.click('#user-btn');
    await page.check('#user-pop input[value="detailed"]');
    expect(await attr(page, 'body')).toBe('detailed');
    await page.check('#user-pop input[value="clean"]');
    expect(await attr(page, 'body')).toBe('clean');
    expect(await events(page)).toEqual([
      { on: 'BODY', detail: { scope: 'user', mode: 'detailed' } },
      { on: 'BODY', detail: { scope: 'user', mode: 'clean' } },
    ]);
  });

  test('card scope sets and removes data-display on the card only ("inherit" removes it)', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.click('#marked-btn');
    await page.check('#marked-pop input[value="detailed"]');
    expect(await attr(page, '#marked')).toBe('detailed');
    expect(await attr(page, 'body')).toBeNull();
    await page.check('#marked-pop input[value="inherit"]');
    expect(await attr(page, '#marked')).toBeNull();
    expect(await events(page)).toEqual([
      { on: 'marked', detail: { scope: 'card', mode: 'detailed' } },
      { on: 'marked', detail: { scope: 'card', mode: 'inherit' } },
    ]);
  });

  test('the attribute drives the CSS custom property, nearest ancestor wins', async ({ page }, testInfo) => {
    await open(page, testInfo);
    const detailed = (sel) => page.locator(sel).evaluate((el) => getComputedStyle(el).getPropertyValue('--oc-detailed').trim());
    expect(await detailed('#marked')).toBe('0');
    await page.click('#user-btn');
    await page.check('#user-pop input[value="detailed"]');
    expect(await detailed('#marked')).toBe('1');      // inherited from body
    await page.keyboard.press('Escape');              // the open user menu would cover the next button
    await page.click('#marked-btn');
    await page.check('#marked-pop input[value="clean"]');
    expect(await detailed('#marked')).toBe('0');      // card override beats body
  });

  test('re-selecting the already-checked radio fires no change (why the app must render data-display on load)', async ({ page }, testInfo) => {
    await open(page, testInfo);
    // Server-rendered state: Detailed radio checked, but nothing wrote data-display on the body.
    await page.evaluate(() => { document.querySelector('#user-pop input[value="detailed"]').checked = true; });
    await page.click('#user-btn');
    await page.check('#user-pop input[value="detailed"]');   // already checked: a no-op for the browser
    expect(await attr(page, 'body')).toBeNull();
    expect(await events(page)).toEqual([]);
  });
});

test.describe('card scope reach', () => {
  test('data-display-card beats the outer section', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.click('#marked-btn');
    await page.check('#marked-pop input[value="detailed"]');
    expect(await attr(page, '#marked')).toBe('detailed');
    expect(await attr(page, '#outer')).toBeNull();
  });

  test('a plain div card without data-display-card changes the outer section', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.click('#plain-btn');
    await page.check('#plain-pop input[value="detailed"]');
    expect(await attr(page, '#outer')).toBe('detailed');
    expect(await attr(page, '#plain')).toBeNull();
  });

  test('a control in a panel band changes that panel, not the table or page', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.click('#panel-btn');
    await page.check('#panel-pop input[value="detailed"]');
    expect(await attr(page, '#panel')).toBe('detailed');
    expect(await attr(page, '#panel-table')).toBeNull();
    expect(await attr(page, 'body')).toBeNull();
  });

  test('a control that is on no section, table or card is a no-op', async ({ page }, testInfo) => {
    await open(page, testInfo);
    // Move the card form out under <body> directly: nothing to match, so nothing changes.
    await page.evaluate(() => {
      const form = document.querySelector('#plain-pop form');
      document.body.appendChild(form);
    });
    await page.check('input[name="p"][value="detailed"]');
    expect(await attr(page, 'body')).toBeNull();
    expect(await events(page)).toEqual([]);
  });
});

test('Enter on a radio is blocked and does not submit the surrounding form', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.focus('#enter-radio');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.__submitted)).toBeUndefined();
});

test.describe('position()', () => {
  const box = (page, sel) => page.locator(sel).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });

  test('opens pinned under its button, left-aligned', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.click('#user-btn');
    const b = await box(page, '#user-btn');
    const m = await box(page, '#user-pop');
    expect(m.left).toBeCloseTo(b.left, 0);
    expect(m.top).toBeCloseTo(b.bottom + 8, 0);
  });

  test('flips above the button when it would run off the bottom', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.click('#bottom-btn');
    const b = await box(page, '#bottom-btn');
    const m = await box(page, '#bottom-pop');
    expect(m.bottom).toBeCloseTo(b.top - 8, 0);
    expect(m.top).toBeGreaterThanOrEqual(8);
  });

  test('right-aligns to the button when it would run off the right edge', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.click('#right-btn');
    const b = await box(page, '#right-btn');
    const m = await box(page, '#right-pop');
    expect(m.right).toBeCloseTo(b.right, 0);
    expect(m.right).toBeLessThanOrEqual(800 - 8 + 0.5);
  });

  // The menu has no size until it is shown, so the first (beforetoggle) pass can only guess. Between
  // that pass and the second (toggle) pass the browser may paint, so what is visible then must
  // already be the final position, or be hidden. Sampled at the start of `toggle` (a window-capture
  // listener runs before display-mode.js's document-capture one), i.e. the state that could paint.
  for (const [name, btn, pop] of [['right edge', '#right-btn', '#right-pop'], ['bottom edge', '#bottom-btn', '#bottom-pop']]) {
    test(`no visible jump between the two placement passes near the ${name}`, async ({ page }, testInfo) => {
      await open(page, testInfo);
      await page.evaluate((sel) => {
        window.__firstPass = null;
        window.addEventListener('toggle', (e) => {
          if (e.newState !== 'open' || !e.target.matches(sel)) return;
          const r = e.target.getBoundingClientRect();
          window.__firstPass = { left: r.left, top: r.top, visibility: getComputedStyle(e.target).visibility };
        }, true);
      }, pop);
      await page.click(btn);
      // `toggle` is queued as its own task after the click, so it can still be pending when click()
      // resolves; wait for the sample instead of reading it immediately.
      await page.waitForFunction(() => window.__firstPass !== null);
      const first = await page.evaluate(() => window.__firstPass);
      const m = await box(page, pop);
      expect(await page.locator(pop).evaluate((el) => getComputedStyle(el).visibility)).toBe('visible');
      if (first.visibility === 'visible') {
        expect(first.left).toBeCloseTo(m.left, 0);
        expect(first.top).toBeCloseTo(m.top, 0);
      }
    });
  }

  test('a resize while open re-places the menu', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.click('#bottom-btn');
    await page.setViewportSize({ width: 800, height: 900 });   // plenty of room below now? button is pinned to bottom
    const b = await box(page, '#bottom-btn');
    const m = await box(page, '#bottom-pop');
    expect(m.bottom).toBeCloseTo(b.top - 8, 0);                 // still flipped: button sits near the new bottom
  });

  test('Escape closes the popover and the next open is placed again', async ({ page }, testInfo) => {
    await open(page, testInfo);
    await page.click('#user-btn');
    await page.keyboard.press('Escape');
    await expect(page.locator('#user-pop')).toBeHidden();
    await page.click('#user-btn');
    const b = await box(page, '#user-btn');
    const m = await box(page, '#user-pop');
    expect(m.top).toBeCloseTo(b.bottom + 8, 0);
  });
});
