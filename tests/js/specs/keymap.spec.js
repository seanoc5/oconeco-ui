const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// Any uncaught script error on the page fails the test, as in table-expand.spec.js.
let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

// Registers a counting binding and returns a reader for the count.
async function setup(page, testInfo, keys) {
  await page.goto(fixtureUrl('keymap.html', testInfo));
  if (testInfo.project.name.startsWith('htmx-')) {
    const want = testInfo.project.name.replace('htmx-', '');
    expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
  }
  await page.evaluate((k) => {
    window.__fired = 0;
    window.keymap.register({ id: 't.count', scope: 'global', keys: k, label: 'count', handler: () => { window.__fired++; } });
  }, keys);
  return { fired: () => page.evaluate(() => window.__fired) };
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

test.describe('typingGuard / allowWhileTyping (per binding)', () => {
  test('typingGuard keeps a named key quiet in a text field but not elsewhere', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('keymap.html', testInfo));
    await page.evaluate(() => {
      window.__n = 0;
      window.keymap.register({ id: 't.down', keys: ['ArrowDown'], typingGuard: true, label: 'down', handler: () => { window.__n++; } });
    });
    await page.focus('#txt');
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => window.__n)).toBe(0);
    await page.focus('#btn');
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => window.__n)).toBe(1);
  });

  test('without typingGuard a named key fires in a text field', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('keymap.html', testInfo));
    await page.evaluate(() => {
      window.__n = 0;
      window.keymap.register({ id: 't.down', keys: ['ArrowDown'], label: 'down', handler: () => { window.__n++; } });
    });
    await page.focus('#txt');
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => window.__n)).toBe(1);
  });

  test('allowWhileTyping fires in a field while a guarded sibling on the same key stays quiet', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('keymap.html', testInfo));
    await page.evaluate(() => {
      window.__own = 0; window.__page = 0;
      window.keymap.register({ id: 't.own', keys: ['ArrowDown'], allowWhileTyping: true, label: 'own', handler: () => { window.__own++; } });
      window.keymap.register({ id: 't.page', keys: ['ArrowDown'], typingGuard: true, label: 'page', handler: () => { window.__page++; } });
    });
    await page.focus('#txt');
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => [window.__own, window.__page])).toEqual([1, 0]);
  });

  test('allowWhileTyping lets a single character fire in a text field', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('keymap.html', testInfo));
    await page.evaluate(() => {
      window.__n = 0;
      window.keymap.register({ id: 't.x', keys: ['x'], allowWhileTyping: true, label: 'x', handler: () => { window.__n++; } });
    });
    await page.focus('#txt');
    await page.keyboard.press('x');
    expect(await page.evaluate(() => window.__n)).toBe(1);
  });
});

test.describe('overlay Customize link', () => {
  test('points at /settings/keyboard by default', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('keymap.html', testInfo));
    await page.evaluate(() => window.keymap.showOverlay());
    await expect(page.locator('#keymap-help-overlay a[href="/settings/keyboard"]')).toHaveCount(1);
  });

  test('is dropped when the page sets an empty keymap-customize-url meta', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('keymap.html', testInfo));
    await page.evaluate(() => {
      const m = document.createElement('meta'); m.name = 'keymap-customize-url'; m.content = '';
      document.head.appendChild(m);
      window.keymap.showOverlay();
    });
    await expect(page.locator('#keymap-help-overlay a')).toHaveCount(0);
  });
});

test.describe('overlay native <dialog> and focus (SAMlytics#955, oconeco-ui#334)', () => {
  test('renders native <dialog> via showModal(), accessible Close button, UI-GEN-12 heading, Escape/Close/backdrop dismissal, and focus restoration', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('keymap.html', testInfo));
    await page.focus('#btn');
    await page.keyboard.press('Shift+?');

    const dlg = page.locator('#keymap-help-overlay');
    await expect(dlg).toBeVisible();
    await expect(dlg).toHaveAttribute('open', '');
    expect(await dlg.evaluate((el) => el.tagName)).toBe('DIALOG');
    expect(await dlg.evaluate((el) => el.matches(':modal'))).toBe(true);

    // UI-GEN-12 heading + accessible Close button with aria-hidden SVG
    const heading = dlg.locator('h2');
    await expect(heading).toHaveText('Keyboard shortcuts');
    await expect(heading).toHaveClass(/\btext-base\b/);
    await expect(heading).toHaveClass(/\bfont-bold\b/);
    const closeBtn = page.locator('#keymap-help-close');
    await expect(closeBtn).toHaveAttribute('aria-label', 'Close');
    await expect(closeBtn).toHaveAccessibleName('Close');
    await expect(closeBtn.locator('svg')).toHaveAttribute('aria-hidden', 'true');

    // Focus starts inside the modal <dialog>, Tab cycles to the Customize link, Shift+Tab returns to Close
    const inside = () => page.evaluate(() => document.getElementById('keymap-help-overlay').contains(document.activeElement));
    expect(await inside()).toBe(true);
    await expect(closeBtn).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dlg.locator('a[href="/settings/keyboard"]')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(closeBtn).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(dlg).toBeHidden();
    await expect(dlg).not.toHaveAttribute('open', '');
    expect(await page.evaluate(() => document.activeElement.id)).toBe('btn');

    // Reopen via showOverlay(), close via #keymap-help-close button -> restores focus
    await page.evaluate(() => window.keymap.showOverlay());
    await expect(dlg).toBeVisible();
    await closeBtn.click();
    await expect(dlg).toBeHidden();
    expect(await page.evaluate(() => document.activeElement.id)).toBe('btn');

    // Reopen and click outside on backdrop -> closes and restores focus
    await page.evaluate(() => window.keymap.showOverlay());
    await expect(dlg).toBeVisible();
    await page.mouse.click(2, 2);
    await expect(dlg).toBeHidden();
    expect(await page.evaluate(() => document.activeElement.id)).toBe('btn');
  });

  test('Escape inside ? <dialog> does not pop an underlying keymap layer', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('keymap.html', testInfo));
    await page.evaluate(() => {
      window.__outerPopped = 0;
      window.keymap.pushLayer('outer-row', () => { window.__outerPopped++; });
    });
    await page.focus('#btn');
    await page.keyboard.press('Shift+?');
    await expect(page.locator('#keymap-help-overlay')).toBeVisible();

    // First Escape closes only the ? <dialog>, leaving the outer layer intact.
    await page.keyboard.press('Escape');
    await expect(page.locator('#keymap-help-overlay')).toBeHidden();
    expect(await page.evaluate(() => window.__outerPopped)).toBe(0);

    // Second Escape pops the outer layer normally.
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => window.__outerPopped)).toBe(1);
  });
});

test.describe('Escape layer stack respects event.defaultPrevented (oconeco-ui#331)', () => {
  test('does not pop a layer when an inner keydown listener already called preventDefault()', async ({ page }, testInfo) => {
    await page.goto(fixtureUrl('keymap.html', testInfo));
    await page.evaluate(() => {
      window.__popped = 0;
      window.__inner = 0;
      window.keymap.pushLayer('outer', () => { window.__popped++; });
      document.getElementById('txt').addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          window.__inner++;
          e.preventDefault();
        }
      });
    });
    await page.focus('#txt');
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => [window.__inner, window.__popped])).toEqual([1, 0]);

    // Once focus moves out of the consuming element, Escape still pops the outer layer.
    await page.focus('#btn');
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => window.__popped)).toBe(1);
  });
});
