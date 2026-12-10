const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// oconeco-ui#194: panels open at their optimal height, capped at 95% of the window; the primary
// table is held to ~90% of the space below its top. Runs in Chrome and Firefox (see the config).

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const SIZES = [{ width: 1280, height: 800 }, { width: 1920, height: 1080 }];

async function open(page, testInfo, size) {
  await page.setViewportSize(size);
  await page.goto(fixtureUrl('fit-viewport.html', testInfo));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// Height of the whole section and of its body.
const box = (page, id) => page.evaluate((i) => {
  const s = document.getElementById(i);
  const b = s.querySelector('[data-panel-body]');
  return { section: s.offsetHeight, body: b.offsetHeight, top: s.getBoundingClientRect().top + window.scrollY,
           scrolls: b.scrollHeight > b.clientHeight, pageScroll: document.documentElement.scrollHeight };
}, id);

for (const size of SIZES) {
  test.describe(`${size.width}x${size.height}`, () => {
    test('long text stops at 95% of the window and scrolls inside', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const b = await box(page, 'text');
      expect(b.section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
      expect(b.section).toBeGreaterThan(size.height * 0.9); // fills up to the cap, not less
      expect(b.scrolls).toBe(true);
    });

    test('short text keeps its natural height: no cap, no blank space', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const b = await box(page, 'short');
      expect(b.body).toBeLessThan(100);
      expect(b.scrolls).toBe(false);
    });

    test('the primary table fills ~90% of the space below its top, rows scroll inside', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const r = await page.evaluate(() => {
        const s = document.getElementById('primary');
        const rect = s.getBoundingClientRect();
        const scroll = s.querySelector('.scroll');
        const pager = s.querySelector('.pager').getBoundingClientRect();
        return { top: rect.top, height: rect.height, bottom: rect.bottom, vh: window.innerHeight,
                 inner: scroll.scrollHeight > scroll.clientHeight, pagerBottom: pager.bottom };
      });
      const free = r.vh - r.top;
      expect(r.height / free).toBeGreaterThan(0.8);
      expect(r.height / free).toBeLessThanOrEqual(0.9);
      expect(r.inner).toBe(true);                    // the table, not the card, scrolls
      expect(r.pagerBottom).toBeLessThanOrEqual(r.vh); // pager stays in view
    });

    test('a primary table that starts below the fold is not squashed', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      await page.evaluate(() => {
        const spacer = document.createElement('div');
        spacer.style.height = (window.innerHeight + 200) + 'px';
        document.querySelector('main').prepend(spacer);
        window.dispatchEvent(new Event('resize'));
      });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const b = await box(page, 'primary');
      expect(b.section).toBeGreaterThan(size.height * 0.5);
      expect(b.section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
    });

    test('a later table gets the 95% cap only', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const b = await box(page, 'second');
      expect(b.section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
    });

    test('a saved height beats the automatic one, even past the cap', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      expect((await box(page, 'saved')).body).toBeGreaterThan(1400);
    });

    test('a dragged height beats the cap and is saved, the automatic one is not', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      await page.evaluate(() => {
        window.__saves = [];
        window.fetch = (u, o) => { window.__saves.push(JSON.parse(o.body)); return Promise.resolve({}); };
        const m = document.createElement('meta'); m.name = 'oconeco-panel-prefs-url'; m.content = '/p'; document.head.appendChild(m);
      });
      const saves = await page.evaluate(() => {
        const b = document.getElementById('text-body');
        const r = b.getBoundingClientRect();
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.right - 4, clientY: r.bottom - 4 }));
        b.style.height = (window.innerHeight * 1.5) + 'px'; // what the browser's handle would do
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        window.dispatchEvent(new Event('resize'));
        return window.__saves;
      });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      expect(saves.length).toBe(1);
      expect(saves[0].panelId).toBe('text');
      const b = await box(page, 'text');
      expect(b.body).toBeGreaterThan(size.height * 1.2); // the cap no longer applies
    });

    test('a click on the resize corner of a fitted panel changes and saves nothing', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const r = await page.evaluate(() => {
        window.__saves = [];
        window.fetch = (u, o) => { window.__saves.push(JSON.parse(o.body)); return Promise.resolve({}); };
        const m = document.createElement('meta'); m.name = 'oconeco-panel-prefs-url'; m.content = '/p'; document.head.appendChild(m);
        const b = document.getElementById('text-body');
        const before = b.offsetHeight, rect = b.getBoundingClientRect();
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: rect.right - 4, clientY: rect.bottom - 4 }));
        const during = b.offsetHeight;
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        return { before, during, after: b.offsetHeight, inline: b.style.height, saves: window.__saves };
      });
      expect(Math.abs(r.during - r.before)).toBeLessThanOrEqual(2); // rounding only, not a jump to the content height
      expect(r.after).toBe(r.before);
      expect(r.inline).toBe('');
      expect(r.saves).toEqual([]);
    });

    test('resizing the window refits an automatic panel', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      await page.setViewportSize({ width: size.width, height: 600 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      expect((await box(page, 'text')).section).toBeLessThanOrEqual(570 + 1);
    });
  });
}

test('screenshots', async ({ page }, testInfo) => {
  test.skip(!process.env.FIT_SHOTS, 'only when capturing evidence');
  for (const size of SIZES) {
    await open(page, testInfo, size);
    await page.screenshot({ path: `${process.env.FIT_SHOTS}/fit-${testInfo.project.name}-${size.width}x${size.height}.png` });
  }
});
