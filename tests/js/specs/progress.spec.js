// oconeco/progress (oconeco-ui#347): the shared contract for both modes. Streamed is driven for real by
// working.js; polled is a static mirror of the compact job line (the poll itself is job-progress-compact.spec.js).
const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => { expect(pageErrors).toEqual([]); });

async function open(page, testInfo) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(fixtureUrl('progress.html', testInfo));
  await page.evaluate(() => {
    window.__stops = 0;
    window.w = OconecoWorking.mount(document.getElementById('p-streamed'), { onStop: () => { window.__stops += 1; } });
  });
}

test('each mode has exactly one role=status, on the step text (streamed) or the state word (polled)', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => w.start('Reading documents', { n: 2, of: 5 }));
  await expect(page.locator('#p-streamed [role="status"]')).toHaveCount(1);
  await expect(page.locator('#p-streamed [role="status"]')).toHaveAttribute('data-working-step', '');
  await expect(page.locator('#p-polled [role="status"]')).toHaveCount(1);
  await expect(page.locator('#p-polled [role="status"]')).toHaveText('Running');
});

test('streamed: step, n of N, elapsed, a stall warning in words, and Stop', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => w.start('Reading documents', { n: 2, of: 5 }));
  await expect(page.locator('#p-streamed [data-working-step]')).toContainText('Reading documents');
  await expect(page.locator('#p-streamed [data-working-n]')).toContainText('2 of 5');
  await page.clock.runFor(21000);
  await expect(page.locator('#p-streamed')).toHaveAttribute('data-stalled', '');
  await expect(page.locator('#p-streamed [data-working-step]')).toContainText('still waiting');
  await expect(page.locator('#p-streamed [data-working-elapsed]')).toHaveText('21 s');
  await page.locator('#p-streamed [data-working-stop]').click();
  expect(await page.evaluate(() => window.__stops)).toBe(1);
});

test('polled: counts, rate, time left and a stall warning in words sit in the same line', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const line = page.locator('#p-polled');
  await expect(line).toContainText('3,000 of 12,000 (25%)');
  await expect(line).toContainText('300/min');
  await expect(line).toContainText('left');
  await expect(line).toContainText('may be stuck');
  await expect(page.locator('#p-polled [role="progressbar"]')).toHaveAttribute('aria-valuenow', '25');
});

test('prefers-reduced-motion: nothing in either mode animates, and the seconds still count', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, testInfo);
  await page.evaluate(() => w.start('Thinking'));
  await page.clock.runFor(2000);
  await expect(page.locator('#p-streamed [data-working-elapsed]')).toHaveText('2 s');
  const moving = await page.evaluate(() => Array.from(document.querySelectorAll('#p-streamed *, #p-polled, #p-polled *'))
    .filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' || parseFloat(s.transitionDuration) > 0; })
    .map((e) => e.tagName + '.' + e.className));
  expect(moving).toEqual([]);
});
