const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Registers a counting binding and returns a reader for the count.
async function setup(page, testInfo, keys) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(fixtureUrl('keymap.html', testInfo));
  const want = testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
  await page.evaluate((k) => {
    window.__fired = 0;
    window.keymap.register({ id: 't.count', scope: 'global', keys: k, label: 'count', handler: () => { window.__fired++; } });
  }, keys);
  return { fired: () => page.evaluate(() => window.__fired), errors };
}

test.describe('single-character shortcut', () => {
  test('fires with nothing focused', async ({ page }, testInfo) => {
    const k = await setup(page, testInfo, ['x']);
    await page.keyboard.press('x');
    expect(await k.fired()).toBe(1);
  });

  // The regression issue #11 fixed: a clicked checkbox stays focused and used to swallow keys.
  for (const sel of ['#chk', '#rad', '#btn']) {
    test(`fires with ${sel} focused (no typed text)`, async ({ page }, testInfo) => {
      const k = await setup(page, testInfo, ['x']);
      await page.focus(sel);
      await page.keyboard.press('x');
      expect(await k.fired()).toBe(1);
    });
  }

  for (const sel of ['#txt', '#num', '#ta', '#sel', '#ce']) {
    test(`does not fire with ${sel} focused (typing target)`, async ({ page }, testInfo) => {
      const k = await setup(page, testInfo, ['x']);
      await page.focus(sel);
      await page.keyboard.press('x');
      expect(await k.fired()).toBe(0);
    });
  }

  test('a real modifier chord still fires inside a text input', async ({ page }, testInfo) => {
    const k = await setup(page, testInfo, ['Control+k']);
    await page.focus('#txt');
    await page.keyboard.press('Control+k');
    expect(await k.fired()).toBe(1);
  });

  test('a two-step sequence fires with a checkbox focused', async ({ page }, testInfo) => {
    const k = await setup(page, testInfo, ['g 1']);
    await page.focus('#chk');
    await page.keyboard.press('g');
    await page.keyboard.press('1');
    expect(await k.fired()).toBe(1);
  });
});

test('register refuses a reserved combination', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('keymap.html', testInfo));
  const ok = await page.evaluate(() => {
    const orig = console.error; console.error = () => {};
    const r = window.keymap.register({ id: 't.bad', keys: ['Control+w'], handler: () => {} });
    console.error = orig;
    return r;
  });
  expect(ok).toBe(false);
});

test('unregister stops a binding firing', async ({ page }, testInfo) => {
  const k = await setup(page, testInfo, ['x']);
  await page.evaluate(() => window.keymap.unregister('t.count'));
  await page.keyboard.press('x');
  expect(await k.fired()).toBe(0);
});
