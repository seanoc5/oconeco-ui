// The checker checks itself: fixtures/good.html must pass, fixtures/bad.html must be reported for
// every rule it breaks. Guards against a check that silently stops catching things.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { VIEWPORTS, TOUCH_CONTEXT, checkPage } = require('./baseline');

const NAV = { toggle: '#nav-toggle', sidebar: '#sidebar', backdrop: '#nav-backdrop', links: '#sidebar a' };
const url = (f) => 'file://' + path.resolve(__dirname, 'fixtures', f);

for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ ...TOUCH_CONTEXT, viewport: { width: vp.width, height: vp.height } });

    test('good fixture passes every rule', async ({ page }) => {
      await page.goto(url('good.html'));
      expect(await checkPage(page, { nav: NAV })).toEqual([]);
    });

    test('bad fixture is reported for rules 1, 2, 3, 5 and 6', async ({ page }) => {
      await page.goto(url('bad.html'));
      const v = (await checkPage(page, { nav: { toggle: '#nav-toggle', sidebar: '#sidebar', links: '#sidebar a' } })).join('\n');
      for (const rule of [1, 2, 3, 5, 6]) expect(v, `rule ${rule} not reported`).toContain(`rule ${rule}:`);
    });

    test('skip waives a rule for one page', async ({ page }) => {
      await page.goto(url('bad.html'));
      const v = (await checkPage(page, { skip: [1, 2, 6] })).join('\n');
      expect(v).toBe('');
    });
  });
}
