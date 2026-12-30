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

// A fake clock (Date, setInterval, setTimeout) so the 20 s stall is tested without waiting.
async function open(page, testInfo, opts) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000); // time moves only with runFor, so a slow machine cannot skew the seconds
  await page.goto(fixtureUrl('working.html', testInfo));
  await page.evaluate((o) => {
    window.__stops = 0;
    window.w = OconecoWorking.mount(document.getElementById('w1'), Object.assign({ onStop: () => { window.__stops += 1; } }, o || {}));
  }, opts);
}

test('start shows the line with the step, a glyph in the accent colour and a counting elapsed', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await expect(page.locator('#w1')).toBeHidden();
  await page.evaluate(() => w.start('Searching your corpora'));
  await expect(page.locator('#w1')).toBeVisible();
  await expect(page.locator('#w1')).toHaveAttribute('data-state', 'running');
  await expect(page.locator('#w1 [data-working-step]')).toHaveText('Searching your corpora');
  await expect(page.locator('#w1 [data-working-elapsed]')).toHaveText('0 s');
  await page.clock.runFor(12000);
  await expect(page.locator('#w1 [data-working-elapsed]')).toHaveText('12 s');
  await page.clock.runFor(53000);
  await expect(page.locator('#w1 [data-working-elapsed]')).toHaveText('1 min 05 s');
});

test('steps update, with n of N when known, and the live region holds the step only', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => w.start('Searching your corpora'));
  await page.evaluate(() => w.step('Reading 6 documents', { n: 2, of: 5 }));
  await expect(page.locator('#w1 [data-working-step]')).toHaveText('Reading 6 documents (2 of 5)');
  await page.evaluate(() => w.step('Writing the answer'));
  await expect(page.locator('#w1 [data-working-step]')).toHaveText('Writing the answer');
  const status = page.locator('#w1 [role="status"][aria-live="polite"]');
  await expect(status).toHaveCount(1);
  await expect(status).not.toContainText(/\d+ s/);
  await expect(page.locator('#w1 [data-working-elapsed]')).toHaveAttribute('aria-hidden', 'true');
});

test('no event for 20 s says so, seconds counting since the last event; an event clears it', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => w.start('Writing the answer'));
  await page.clock.runFor(19000);
  await expect(page.locator('#w1')).not.toHaveAttribute('data-stalled', /.*/);
  await page.clock.runFor(2000); // 21 s
  await expect(page.locator('#w1')).toHaveAttribute('data-stalled', '');
  await expect(page.locator('#w1 .oc-working__line')).toHaveText('Writing the answer · still waiting on the model, 21 s');
  await page.clock.runFor(13000); // 34 s
  await expect(page.locator('#w1 .oc-working__line')).toHaveText('Writing the answer · still waiting on the model, 34 s');
  // the announced region does not change while the seconds count
  await expect(page.locator('#w1 [data-working-step]')).toHaveText('Writing the answer · still waiting on the model');
  await page.evaluate(() => w.beat());
  await expect(page.locator('#w1')).not.toHaveAttribute('data-stalled', /.*/);
  await expect(page.locator('#w1 .oc-working__line')).toHaveText('Writing the answer');
});

for (const theme of ['charcoal', 'night', 'high-contrast', 'federal-teal']) {
  test(`colours come from the ${theme} theme tokens: glyph accent, step ink, stall warn`, async ({ page }, testInfo) => {
    await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000); // time moves only with runFor, so a slow machine cannot skew the seconds
    await page.goto(fixtureUrl('working.html', testInfo) + '&theme=' + theme);
    const c = await page.evaluate(() => {
      const w = OconecoWorking.mount(document.getElementById('w1'), {});
      w.start('Thinking');
      const tok = (name) => { const p = document.createElement('i'); p.style.color = 'var(' + name + ')'; document.body.appendChild(p); return getComputedStyle(p).color; };
      const at = (sel) => getComputedStyle(document.querySelector(sel)).color;
      return { glyph: at('#w1 [data-working-glyph]'), step: at('#w1 [data-working-step]'), accent: tok('--accent'), ink: tok('--ink'), warn: tok('--warn') };
    });
    expect(c.glyph).toBe(c.accent);
    expect(c.step).toBe(c.ink);
    await page.clock.runFor(21000);
    const warn = await page.evaluate(() => getComputedStyle(document.querySelector('#w1 [data-working-step]')).color);
    expect(warn).toBe(c.warn);
    expect(c.warn).not.toBe(c.ink);
  });
}

test('Stop calls onStop; no onStop means no Stop button', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => w.start('Thinking'));
  await expect(page.locator('#w1 [data-working-stop]')).toBeVisible();
  await page.click('#w1 [data-working-stop]');
  expect(await page.evaluate(() => window.__stops)).toBe(1);

  await page.evaluate(() => { window.w2 = OconecoWorking.mount(document.getElementById('w2')); w2.start('Thinking'); });
  await expect(page.locator('#w2 [data-working-stop]')).toBeHidden();
});

test('Esc inside escScope stops a running call, and does nothing once it has finished', async ({ page }, testInfo) => {
  await open(page, testInfo, { escScope: null });
  await page.evaluate(() => {
    w.destroy();
    window.w = OconecoWorking.mount(document.getElementById('w1'), { onStop: () => { window.__stops += 1; w.cancel(); }, escScope: document.body });
    w.start('Thinking');
  });
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__stops)).toBe(1);
  await expect(page.locator('#w1')).toHaveAttribute('data-state', 'cancelled');
  await expect(page.locator('#w1 [data-working-step]')).toHaveText('Stopped');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__stops)).toBe(1);
});

test('done and failed end the clock and keep the final text', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => w.start('Thinking'));
  await page.clock.runFor(30000);
  await page.evaluate(() => w.done());
  await expect(page.locator('#w1')).toHaveAttribute('data-state', 'done');
  await expect(page.locator('#w1 [data-working-step]')).toHaveText('Done');
  await expect(page.locator('#w1 [data-working-stop]')).toBeHidden();
  await expect(page.locator('#w1')).not.toHaveAttribute('data-stalled', /.*/);
  await page.clock.runFor(60000); // a finished line never turns into a stall
  await expect(page.locator('#w1 [data-working-step]')).toHaveText('Done');
  await page.evaluate(() => { w.start('Again'); w.fail('The answer failed'); });
  await expect(page.locator('#w1')).toHaveAttribute('data-state', 'failed');
});

test('the glyph cycles, and with prefers-reduced-motion it stays still while the seconds count', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => w.start('Thinking'));
  const seen = new Set();
  for (let i = 0; i < 8; i++) {
    seen.add(await page.locator('#w1 [data-working-glyph]').textContent());
    await page.clock.runFor(150);
  }
  expect(seen.size).toBeGreaterThan(3);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { w.hide(); w.start('Thinking'); });
  const first = await page.locator('#w1 [data-working-glyph]').textContent();
  await page.clock.runFor(2000);
  expect(await page.locator('#w1 [data-working-glyph]').textContent()).toBe(first);
  await expect(page.locator('#w1 [data-working-elapsed]')).toHaveText('2 s');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('#w1 [data-working-glyph]')).animationName)).toBe('none');
});

test('build() makes the same DOM the Thymeleaf fragment renders', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const shape = await page.evaluate(() => {
    const sig = (root) => Array.from(root.querySelectorAll('*')).map((e) => e.tagName + '.' + e.className + '|' + e.getAttributeNames().sort().join(','));
    OconecoWorking.mount(document.getElementById('w2'), {});
    return { fragment: sig(document.getElementById('w1')), built: sig(document.getElementById('w2')) };
  });
  expect(shape.built).toEqual(shape.fragment);
});

test('a stalled line keeps the step and its n of N once; with no step it reads as before', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => w.start('Reading 6 documents', { n: 3, of: 8 }));
  await page.clock.runFor(21000);
  await expect(page.locator('#w1 .oc-working__line')).toHaveText('Reading 6 documents · still waiting on the model (3 of 8), 21 s');
  await expect(page.locator('#w1 [role="status"]')).not.toContainText(/\d+ s/);
  await page.evaluate(() => w.step('', null));
  await page.clock.runFor(21000);
  await expect(page.locator('#w1 .oc-working__line')).toHaveText('still waiting on the model, 21 s');
});

test('a long stalled step wraps at 375 px instead of overflowing', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await open(page, testInfo);
  await page.evaluate(() => w.start('Reading a very long list of documents from every corpus you can see', { n: 3, of: 8 }));
  await page.clock.runFor(21000);
  const fits = await page.evaluate(() => {
    const r = document.getElementById('w1');
    return r.scrollWidth <= r.clientWidth && document.documentElement.scrollWidth <= document.documentElement.clientWidth;
  });
  expect(fits).toBe(true);
});
