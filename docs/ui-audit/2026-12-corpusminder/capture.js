#!/usr/bin/env node
// Read-only capture for the 2026-12 corpusminder UI audit (oconeco-ui#199).
//   node capture.js recon <baseURL> <paths...>      status + title + sidebar links, no screenshots
//   node capture.js shots <baseURL> <outDir> <paths...>   screenshots + layout metrics (JSON lines on stdout)
// Reuses the session saved by tests/screens/ux-shots.js (auth/<host>-<port>.json). GET only: it never
// clicks. The first-visit "Sharing and privacy" dialog is hidden with CSS (its button would write a
// preference); dark is shown by setting data-theme on <html> in the page (nothing is saved).
'use strict';
const fs = require('fs'), path = require('path');
const { chromium, devices } = require(path.resolve(__dirname, '../../../tests/screens/node_modules/@playwright/test'));
const [mode, baseURL, ...rest] = process.argv.slice(2);
const u = new URL(baseURL);
const auth = path.resolve(__dirname, '../../../tests/screens/auth', `${u.hostname}-${u.port}.json`);
const slug = (p) => (p.replace(/^\/+|\/+$/g, '').replace(/[^A-Za-z0-9._-]+/g, '_') || 'root');
const HIDE = 'dialog#sharing-notice-dialog{display:none !important}';

function ctxOpts(width, scheme) {
  const b = width < 768 ? { ...devices['iPhone 13'], viewport: { width, height: 844 } } : { viewport: { width, height: 900 } };
  delete b.defaultBrowserType;
  return { ...b, colorScheme: scheme, storageState: auth };
}
async function metrics(page, width) {
  return page.evaluate((width) => {
    const q = (s) => document.querySelectorAll(s);
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const out = {
      title: document.title, h1: (document.querySelector('h1,h2')?.textContent || '').trim().slice(0, 80),
      hScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      tables: q('table').length, libTables: q('[id$="-wrap"] table, table[id]').length,
      sortHeaders: q('th[aria-sort]').length, selects: q('select').length, titleAttrs: q('[title]:not(title)').length,
      hxConfirm: q('[hx-confirm]').length, popovers: q('[popover]').length, panels: q('details,[data-panel]').length,
      buttons: q('button').length, inlineScripts: [...q('script:not([src])')].length,
      pageScrollH: document.documentElement.scrollHeight,
    };
    if (width < 768) {
      const small = [...q('a[href],button,[role=button],input,select')].filter((e) => vis(e) && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44));
      out.smallTargets = small.length; out.visTargets = [...q('a[href],button,[role=button],input,select')].filter(vis).length;
      out.smallInputFont = [...q('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea')].filter((e) => vis(e) && parseFloat(getComputedStyle(e).fontSize) < 16).length;
      const wide = [...q('body *')].filter((e) => vis(e) && e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('[class*=overflow-x],table,pre')).length;
      out.overflowEls = wide;
    }
    return out;
  }, width);
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    if (mode === 'recon') {
      const ctx = await browser.newContext(ctxOpts(1440, 'light')); const page = await ctx.newPage();
      for (const p of rest) {
        const r = await page.goto(baseURL + p, { waitUntil: 'domcontentloaded' }).catch((e) => ({ status: () => 'ERR ' + e.message.slice(0, 40) }));
        await page.waitForTimeout(400);
        console.log(JSON.stringify({ p, status: r.status(), url: page.url().replace(baseURL, ''), title: await page.title().catch(() => '') }));
      }
      await page.goto(baseURL + '/', { waitUntil: 'networkidle' });
      const links = await page.evaluate(() => [...new Set([...document.querySelectorAll('nav a[href], aside a[href], #sidebar a[href]')].map((a) => a.getAttribute('href')))]);
      console.log('SIDEBAR ' + JSON.stringify(links));
      await ctx.close();
    } else if (mode === 'shots') {
      const [out, ...paths] = rest; fs.mkdirSync(out, { recursive: true });
      for (const [width, scheme] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) {
        const ctx = await browser.newContext(ctxOpts(width, scheme)); const page = await ctx.newPage();
        const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 120)); });
        for (const p of paths) {
          errs.length = 0;
          const r = await page.goto(baseURL + p, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => null);
          await page.addStyleTag({ content: HIDE }).catch(() => {});
          if (scheme === 'dark') await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }).catch(() => {});
          await page.waitForTimeout(300);
          const file = path.join(out, `${slug(p)}--${width}-${scheme}.png`);
          await page.screenshot({ path: file, fullPage: false });
          const m = scheme === 'light' ? await metrics(page, width) : {};
          console.log(JSON.stringify({ p, width, scheme, status: r ? r.status() : 0, url: page.url().replace(baseURL, ''), errs: errs.length, ...m }));
        }
        await ctx.close();
      }
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error('capture: ' + e.message); process.exit(1); });
