#!/usr/bin/env node
// Same contexts as tests/screens/ux-shots.js (reuses its saved ux-bot session) plus a settle wait,
// because ux-shots snapshots at network-idle, before htmx fills lazy panels (loading skeletons
// ended up in some phone shots). fand-app ignores the OS colour scheme, so the "dark" shots set
// data-theme=fand-dark on <html> in the page only (the app's own dark theme; nothing is saved).
// GET only; never clicks. Run from the repo root:
//   node docs/ui-audit/2026-12-fand-app/tools/shoot.js http://localhost:8082 <outdir> /path ...
'use strict';
const path = require('path');
const root = path.resolve(__dirname, '../../../..');
const { chromium, devices } = require(path.join(root, 'tests/screens/node_modules/@playwright/test'));
const [base, out, ...paths] = process.argv.slice(2);
const u = new URL(base);
const auth = path.join(root, 'tests/screens/auth', `${u.hostname}-${u.port}.json`);
const slug = (p) => (p.replace(/^\/+|\/+$/g, '').replace(/[^A-Za-z0-9._-]+/g, '_') || 'root');
(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  for (const width of [1440, 390]) for (const scheme of ['light', 'dark']) {
    const o = width < 768 ? { ...devices['iPhone 13'], viewport: { width, height: 844 } }
                          : { viewport: { width, height: 900 } };
    delete o.defaultBrowserType;
    const c = await b.newContext({ ...o, colorScheme: scheme, storageState: auth });
    const p = await c.newPage();
    for (const x of paths) {
      const r = await p.goto(base + x, { waitUntil: 'networkidle' });
      if (scheme === 'dark') await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'fand-dark'));
      await p.waitForTimeout(2500);
      await p.screenshot({ path: path.join(out, `${slug(x)}--${width}-${scheme}.png`) });
      console.log(r.status(), x, width, scheme);
    }
    await c.close();
  }
  await b.close();
})();
