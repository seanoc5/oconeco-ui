// The checker checks itself: fixtures/good.html must pass, fixtures/bad.html must be reported for
// every rule it breaks. Guards against a check that silently stops catching things.
const { test, expect } = require('@playwright/test');
const path = require('path');
const { VIEWPORTS, TOUCH_CONTEXT, checkPage, checkHeaderPin } = require('./baseline');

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

    test('header pinning: the good fixture passes all three variants (#197)', async ({ page }) => {
      await page.goto(url('header-good.html'));
      expect(await checkHeaderPin(page, { toggle: '#nav-toggle' })).toEqual([]);
      expect(await checkPage(page, { headerPin: true, nav: undefined })).toEqual([]);
    });

    test('header pinning: a header without the lib CSS and JS is reported for scroll and large', async ({ page }) => {
      await page.goto(url('header-bad.html'));
      const v = (await checkHeaderPin(page, { toggle: '#nav-toggle' })).join('\n');
      expect(v).toContain('header-pin: data-header=scroll');
      expect(v).toContain('header-pin: data-header=large');
      expect(v).not.toContain('data-header=always');
    });

    test('header pinning: an unmarked header is reported; a short page has nothing to check', async ({ page }) => {
      await page.goto(url('header-none.html'));
      expect((await checkHeaderPin(page)).join('\n')).toContain('no [data-site-header]');
      await page.goto(url('good.html'));
      expect(await checkPage(page, { headerPin: true, skip: [1, 2, 6] })).toEqual(
        ['header-pin: no [data-site-header] element (mark the app header; see docs/oconeco-ui-lib.md "Header pinning")']);
      expect(await checkPage(page, { headerPin: true, skip: [1, 2, 6, 'header-pin'] })).toEqual([]);
    });

    test('skip waives a rule for one page', async ({ page }) => {
      await page.goto(url('bad.html'));
      const v = (await checkPage(page, { skip: [1, 2, 6] })).join('\n');
      expect(v).toBe('');
    });
  });
}
