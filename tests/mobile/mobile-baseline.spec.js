// Runs the mobile baseline against an app. Copy this folder into the app (or run it from here with
// MOBILE_CONFIG pointing at a config) and list the app's pages in mobile.config.json:
//   { "baseURL": "http://localhost:8080", "storageState": "auth.json",
//     "nav": { "toggle": "#nav-toggle", "sidebar": "#sidebar", "backdrop": "#nav-backdrop", "links": "#sidebar a" },
//     "pages": [ "/", "/documents", { "path": "/admin/ui-kit", "skip": [3] } ] }
// `skip` lists rule numbers waived for one page (say why in the PR). See docs/mobile-baseline.md.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { VIEWPORTS, TOUCH_CONTEXT, checkPage } = require('./baseline');

const cfgPath = path.resolve(process.env.MOBILE_CONFIG || path.join(__dirname, 'mobile.config.json'));
const cfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : null;

test.describe('mobile baseline', () => {
  test.skip(!cfg, `no ${cfgPath}; copy mobile.config.example.json to mobile.config.json to check an app`);
  if (!cfg) return;

  for (const vp of VIEWPORTS) {
    test.describe(vp.name, () => {
      test.use({
        ...TOUCH_CONTEXT,
        viewport: { width: vp.width, height: vp.height },
        baseURL: cfg.baseURL,
        ...(cfg.storageState ? { storageState: path.resolve(path.dirname(cfgPath), cfg.storageState) } : {}),
      });
      for (const entry of cfg.pages) {
        const p = typeof entry === 'string' ? { path: entry } : entry;
        test(p.path, async ({ page }, testInfo) => {
          await page.goto(p.path, { waitUntil: 'networkidle' });
          const shot = testInfo.outputPath(`${vp.name}${p.path.replace(/[^a-z0-9]+/gi, '_')}.png`);
          await page.screenshot({ path: shot, fullPage: true });
          await testInfo.attach('screenshot', { path: shot, contentType: 'image/png' });
          const violations = await checkPage(page, { nav: cfg.nav, skip: p.skip, headerPin: cfg.headerPin });
          expect(violations, violations.join('\n')).toEqual([]);
        });
      }
    });
  }
});
