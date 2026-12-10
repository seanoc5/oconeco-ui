const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Covers header-pin.css + header-pin.js (oconeco-ui#197): the three header variants (always /
// scroll / large) at phone and desktop size. The core scenario is the one in the issue: scroll
// down 600px, then back up 50px, and look at where the header is.

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

async function open(page, testInfo, variant, size) {
  await page.setViewportSize(size);
  await page.goto(fixtureUrl('header-pin.html', testInfo));
  await page.evaluate((v) => document.documentElement.setAttribute('data-header', v), variant);
  await frames(page);
}
// Two animation frames: a scroll event, the rAF it queues and the style recalc after it have run.
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
async function scrollTo(page, y) {
  await page.evaluate((to) => window.scrollTo(0, to), y);
  await frames(page);
}
const rect = (page, sel = '#site-header') => page.locator(sel).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom, y: window.scrollY };
});
const hidden = (page) => expect.poll(async () => (await rect(page)).bottom).toBeLessThanOrEqual(0);
const pinned = (page) => expect.poll(async () => (await rect(page)).top).toBeCloseTo(0, 0);

// Where the header must be after "down 600, then up 50", per variant and size.
// 'pinned' = top at 0; 'away' = fully above the viewport; 'natural' = scrolled with the page.
const EXPECT = {
  phone: { always: ['pinned', 'pinned'], scroll: ['away', 'pinned'], large: ['away', 'pinned'] },
  desktop: { always: ['pinned', 'pinned'], scroll: ['natural', 'natural'], large: ['pinned', 'pinned'] },
};

for (const [sizeName, size] of [['phone', PHONE], ['desktop', DESKTOP]]) {
  test.describe(`${sizeName} ${size.width}x${size.height}`, () => {
    for (const variant of ['always', 'scroll', 'large']) {
      test(`${variant}: header after scrolling down 600px and back up 50px`, async ({ page }, testInfo) => {
        await open(page, testInfo, variant, size);
        const [afterDown, afterUp] = EXPECT[sizeName][variant];

        await scrollTo(page, 600);
        if (afterDown === 'pinned') await pinned(page);
        else if (afterDown === 'away') await hidden(page);
        else expect((await rect(page)).top).toBeCloseTo(-600, 0);

        await scrollTo(page, 550);
        if (afterUp === 'pinned') await pinned(page);
        else expect((await rect(page)).top).toBeCloseTo(-550, 0);

        await scrollTo(page, 0);                     // the top of the page always shows it
        await pinned(page);
      });
    }

    for (const variant of ['always', 'scroll', 'large']) {
      test(`${variant}: hiding and showing never moves the page content (no layout jump)`, async ({ page }, testInfo) => {
        await open(page, testInfo, variant, size);
        const docTop = async () => page.locator('#content').evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
        const height = () => page.evaluate(() => document.documentElement.scrollHeight);
        const before = { top: await docTop(), height: await height() };
        await scrollTo(page, 600);
        const down = { top: await docTop(), height: await height() };
        await scrollTo(page, 550);
        await new Promise((r) => setTimeout(r, 350));   // let any slide finish
        const up = { top: await docTop(), height: await height() };
        expect(down).toEqual(before);
        expect(up).toEqual(before);
      });
    }

    for (const variant of ['always', 'scroll', 'large']) {
      test(`${variant}: an in-page anchor lands under its scroll-margin-top and a sticky table header stays in its panel`, async ({ page }, testInfo) => {
        await open(page, testInfo, variant, size);
        await page.click('#to-sec');
        await frames(page);
        expect((await rect(page, '#sec')).top).toBeCloseTo(56, 0);
        await scrollTo(page, 0);
        await page.locator('#panel').evaluate((el) => { el.scrollTop = 100; });
        await frames(page);
        // The cell sticks to the panel's padding edge, i.e. just inside its 1px border.
        const panel = await page.locator('#panel').evaluate((el) => el.getBoundingClientRect().top + el.clientTop);
        const th = (await rect(page, '#panel th')).top;
        expect(th).toBeCloseTo(panel, 0);          // stuck to the panel, whatever the header does
      });
    }
  });
}

test.describe('phone behaviour below lg', () => {
  for (const variant of ['scroll', 'large']) {
    test(`${variant}: under 8px of scroll up does not bring the header back; 8px or more does`, async ({ page }, testInfo) => {
      await open(page, testInfo, variant, PHONE);
      await scrollTo(page, 600);
      await hidden(page);
      await scrollTo(page, 595);                   // 5px up: below the threshold
      await new Promise((r) => setTimeout(r, 350));
      expect((await rect(page)).bottom).toBeLessThanOrEqual(0);
      await scrollTo(page, 590);                   // 10px up in total
      await pinned(page);
    });

    test(`${variant}: a menu button in the header is reachable again after scrolling up a little`, async ({ page }, testInfo) => {
      await open(page, testInfo, variant, PHONE);
      await scrollTo(page, 900);
      await hidden(page);
      await scrollTo(page, 860);
      await pinned(page);
      const toggle = await rect(page, '#nav-toggle');
      expect(toggle.top).toBeGreaterThanOrEqual(0);
      expect(toggle.bottom).toBeLessThanOrEqual(44);
      await page.click('#nav-toggle');             // and it is clickable, not covered
      expect(await page.evaluate(() => document.activeElement.id)).toBe('nav-toggle');
    });

    test(`${variant}: focus entering the hidden header brings it back`, async ({ page }, testInfo) => {
      await open(page, testInfo, variant, PHONE);
      await scrollTo(page, 600);
      await hidden(page);
      await page.evaluate(() => document.getElementById('omni').focus({ preventScroll: true }));
      await pinned(page);
    });

    test(`${variant}: stays shown while a text field in it has focus, hides again once it does not`, async ({ page }, testInfo) => {
      await open(page, testInfo, variant, PHONE);
      await scrollTo(page, 600);
      await hidden(page);
      await scrollTo(page, 560);
      await pinned(page);
      await page.evaluate(() => document.getElementById('omni').focus({ preventScroll: true }));
      await scrollTo(page, 800);
      await new Promise((r) => setTimeout(r, 350));
      expect((await rect(page)).top).toBeCloseTo(0, 0);
      await page.evaluate(() => document.getElementById('omni').blur());
      await scrollTo(page, 900);
      await hidden(page);
    });

    test(`${variant}: stays shown while a menu in it is open (aria-expanded)`, async ({ page }, testInfo) => {
      await open(page, testInfo, variant, PHONE);
      await scrollTo(page, 600);
      await hidden(page);
      await scrollTo(page, 560);
      await pinned(page);
      await page.evaluate(() => document.getElementById('nav-toggle').setAttribute('aria-expanded', 'true'));
      await scrollTo(page, 800);
      await new Promise((r) => setTimeout(r, 350));
      expect((await rect(page)).top).toBeCloseTo(0, 0);
    });
  }

  test('scroll: a header with a focused text field or an open menu is pinned when the page scrolls (not left behind)', async ({ page }, testInfo) => {
    await open(page, testInfo, 'scroll', PHONE);
    await page.evaluate(() => document.getElementById('omni').focus({ preventScroll: true }));
    await scrollTo(page, 600);
    await new Promise((r) => setTimeout(r, 350));
    expect((await rect(page)).top).toBeCloseTo(0, 0);
    await page.evaluate(() => document.getElementById('omni').blur());
    await scrollTo(page, 0);
    await page.evaluate(() => document.getElementById('nav-toggle').setAttribute('aria-expanded', 'true'));
    await scrollTo(page, 700);
    await new Promise((r) => setTimeout(r, 350));
    expect((await rect(page)).top).toBeCloseTo(0, 0);
  });

  test('choosing "Scrolls away" while the header menu is open (the picker lives there) keeps the header on screen', async ({ page }, testInfo) => {
    await open(page, testInfo, 'large', PHONE);
    await scrollTo(page, 600);
    await hidden(page);
    await scrollTo(page, 560);
    await pinned(page);
    await page.evaluate(() => document.getElementById('nav-toggle').setAttribute('aria-expanded', 'true'));
    await page.evaluate(() => document.documentElement.setAttribute('data-header', 'scroll'));
    await frames(page);
    await new Promise((r) => setTimeout(r, 350));
    expect((await rect(page)).top).toBeCloseTo(0, 0);
    // With the menu closed again, the next scroll down lets it go.
    await page.evaluate(() => document.getElementById('nav-toggle').setAttribute('aria-expanded', 'false'));
    await scrollTo(page, 700);
    await hidden(page);
  });

  test('scroll: the header leaves with the page first (nothing is hidden while it is still in view)', async ({ page }, testInfo) => {
    await open(page, testInfo, 'scroll', PHONE);
    await scrollTo(page, 20);
    expect((await rect(page)).top).toBeCloseTo(-20, 0);
    expect(await page.locator('#site-header').getAttribute('data-header-hidden')).toBeNull();
  });

  test('large: the header slides away on the first scroll down, even near the top', async ({ page }, testInfo) => {
    await open(page, testInfo, 'large', PHONE);
    await scrollTo(page, 30);
    await hidden(page);
  });

  test('reduced motion: no slide (instant), otherwise a 0.2s slide', async ({ page }, testInfo) => {
    await open(page, testInfo, 'large', PHONE);
    const duration = () => page.locator('#site-header').evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(await duration()).toBe('0.2s');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await duration()).toBe('0s');
    await scrollTo(page, 600);
    expect((await rect(page)).bottom).toBeLessThanOrEqual(0);   // already gone, no polling
    await scrollTo(page, 550);
    expect((await rect(page)).top).toBeCloseTo(0, 0);           // and already back
  });

  test('always: the CSS adds no transition and no transform of its own', async ({ page }, testInfo) => {
    await open(page, testInfo, 'always', PHONE);
    await scrollTo(page, 600);
    const s = await page.locator('#site-header').evaluate((el) => {
      const c = getComputedStyle(el);
      return { t: c.transitionDuration, tf: c.transform, pos: c.position, hidden: el.hasAttribute('data-header-hidden') };
    });
    expect(s).toEqual({ t: '0s', tf: 'none', pos: 'sticky', hidden: false });
  });
});

test.describe('crossing the lg breakpoint', () => {
  test('a header hidden on a phone is back in place when the window grows to desktop', async ({ page }, testInfo) => {
    await open(page, testInfo, 'large', PHONE);
    await scrollTo(page, 600);
    await hidden(page);
    await page.setViewportSize(DESKTOP);
    await frames(page);
    await pinned(page);
    expect(await page.locator('#site-header').getAttribute('data-header-hidden')).toBeNull();
  });

  test('scroll: it is static on desktop and sticky-and-hiding on a phone', async ({ page }, testInfo) => {
    await open(page, testInfo, 'scroll', DESKTOP);
    const pos = () => page.locator('#site-header').evaluate((el) => getComputedStyle(el).position);
    expect(await pos()).toBe('static');
    await page.setViewportSize(PHONE);
    await frames(page);
    expect(await pos()).toBe('sticky');
  });
});

test.describe('choosing a variant', () => {
  test('the radios set data-header on <html> at once and fire oconeco:header-pin', async ({ page }, testInfo) => {
    await open(page, testInfo, 'always', PHONE);
    await page.evaluate(() => {
      window.__events = [];
      document.addEventListener('oconeco:header-pin', (e) => window.__events.push(e.detail));
    });
    await page.check('#pin-form input[value="scroll"]');
    expect(await page.locator('html').getAttribute('data-header')).toBe('scroll');
    await page.check('#pin-form input[value="large"]');
    expect(await page.locator('html').getAttribute('data-header')).toBe('large');
    await page.check('#pin-form input[value="always"]');
    expect(await page.locator('html').getAttribute('data-header')).toBe('always');
    expect(await page.evaluate(() => window.__events)).toEqual([{ mode: 'scroll' }, { mode: 'large' }, { mode: 'always' }]);
  });

  test('switching to another variant mid-page drops the hidden state', async ({ page }, testInfo) => {
    await open(page, testInfo, 'large', PHONE);
    await scrollTo(page, 600);
    await hidden(page);
    await page.evaluate(() => document.documentElement.setAttribute('data-header', 'always'));
    await frames(page);
    await pinned(page);
  });

  test('an unknown data-header value behaves like always', async ({ page }, testInfo) => {
    await open(page, testInfo, 'bogus', PHONE);
    await scrollTo(page, 600);
    await pinned(page);
  });
});
