#!/usr/bin/env node
// Read-only capture for the 2026-12 civicstrata UI audit (oconeco-ui#202). GET only: never clicks.
//   node capture.js login <baseURL> <authFile>
//   node capture.js recon <baseURL> <authFile> <paths...>        status, final URL, title, bytes (TSV)
//   node capture.js shots <baseURL> <authFile> <outDir> <paths...>  PNGs at 1440/390 x light/dark + metrics (JSON lines)
// Why not tests/screens/ux-shots.js: its login visits "/", which civicstrata redirects to the public
// /dashboard, so Keycloak is never reached and the saved session is empty. Here login starts at /profile.
// The app's SESSION cookie is Secure and the LAN URL is http, so Chrome is launched with
// --unsafely-treat-insecure-origin-as-secure for that origin (test browser only). The public https URL sits
// behind Cloudflare Access and is not used.
// Dark: civicstrata picks its theme server-side per user (a POST); we do not write, so dark is shown by
// setting data-theme="night" on <html> in the page only (nothing is saved).
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium, devices } = require(path.resolve(__dirname, '../../../../tests/screens/node_modules/@playwright/test'));
const [mode, baseURL, auth, ...rest] = process.argv.slice(2);
const slug = (p) => (p.replace(/^\/+|\/+$/g, '').replace(/[^A-Za-z0-9._-]+/g, '_') || 'root');
const isLogin = (u) => /\/realms\/[^/]+\/protocol\/openid-connect\/auth|\/login-actions\//.test(u);
function creds() {
  const t = fs.readFileSync(path.join(os.homedir(), '.config/oconeco-ux-bot/credentials'), 'utf8');
  return Object.fromEntries(t.split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
}
function ctxOpts(width, scheme) {
  const b = width < 768 ? { ...devices['iPhone 13'], viewport: { width, height: 844 } } : { viewport: { width, height: 900 } };
  delete b.defaultBrowserType;
  return { ...b, colorScheme: scheme, storageState: auth };
}
async function login(browser) {
  const { username, password } = creds();
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(baseURL + '/profile', { waitUntil: 'domcontentloaded' });
  if (isLogin(page.url())) {
    await page.fill('#username', username); await page.fill('#password', password);
    await Promise.all([page.waitForURL((u) => u.toString().startsWith(baseURL), { timeout: 30000 }), page.click('#kc-login')]);
  }
  await ctx.storageState({ path: auth }); fs.chmodSync(auth, 0o600); await ctx.close();
  console.log('session saved');
}
async function metrics(page, width) {
  return page.evaluate((width) => {
    const q = (s) => [...document.querySelectorAll(s)];
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const row = document.querySelector('table tbody tr');
    const out = {
      title: document.title, h1: (document.querySelector('h1')?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 70),
      h1count: q('h1').length, crumbs: q('.breadcrumb li, [aria-label=breadcrumb] li').length,
      hScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      pageH: document.documentElement.scrollHeight, tables: q('table').length, rowH: row ? Math.round(row.getBoundingClientRect().height) : null,
      rows: q('table tbody tr').length, sortable: q('th[aria-sort]').length, cards: q('.card').length, selects: q('select').length,
      titleAttrs: q('[title]:not(title)').length, popovers: q('[popover]').length, hxConfirm: q('[hx-confirm]').length,
      btnPrimary: q('.btn-primary').length, h1px: row || document.querySelector('h1') ? Math.round(parseFloat(getComputedStyle(document.querySelector('h1') || document.body).fontSize)) : null,
      bodyPx: Math.round(parseFloat(getComputedStyle(document.body).fontSize)), theme: document.documentElement.dataset.theme || '',
    };
    if (width < 768) {
      const t = q('a[href],button,[role=button],input,select').filter(vis);
      out.smallTargets = t.filter((e) => { const r = e.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length; out.visTargets = t.length;
      out.smallInputFont = q('input:not([type=hidden]):not([type=checkbox]):not([type=radio]),select,textarea').filter((e) => vis(e) && parseFloat(getComputedStyle(e).fontSize) < 16).length;
    }
    return out;
  }, width);
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [`--unsafely-treat-insecure-origin-as-secure=${baseURL}`] });
  try {
    if (mode === 'login') await login(browser);
    else if (mode === 'recon') {
      const ctx = await browser.newContext(ctxOpts(1440, 'light')); const page = await ctx.newPage();
      console.log(['path', 'status', 'final', 'bytes', 'title'].join('\t'));
      for (const p of rest) {
        const r = await page.goto(baseURL + p, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => null);
        await page.waitForTimeout(300);
        const len = (await page.content().catch(() => '')).length;
        console.log([p, r ? r.status() : 'ERR', page.url().replace(baseURL, '').slice(0, 60), len, (await page.title().catch(() => '')).replace(/\s+/g, ' ')].join('\t'));
      }
      await ctx.close();
    } else if (mode === 'shots') {
      const [out, ...paths] = rest; fs.mkdirSync(out, { recursive: true });
      for (const [width, scheme] of [[1440, 'light'], [1440, 'dark'], [390, 'light'], [390, 'dark']]) {
        const ctx = await browser.newContext(ctxOpts(width, scheme)); const page = await ctx.newPage();
        await page.route(/recaptcha|gstatic\.com|google\.com\/recaptcha/, (r) => r.abort()); // third-party captcha never settles; not part of the app UI
        const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 100)); });
        for (const p of paths) {
          errs.length = 0;
          const r = await page.goto(baseURL + p, { waitUntil: 'networkidle', timeout: 45000 }).catch(() => null);
          if (scheme === 'dark') await page.evaluate(() => { document.documentElement.dataset.theme = 'night'; }).catch(() => {});
          await page.waitForTimeout(400);
          const file = path.join(out, `${slug(p)}--${width}-${scheme}.png`);
          await page.screenshot({ path: file, fullPage: false, timeout: 90000, animations: 'disabled', caret: 'hide' }).catch((e) => console.error('SHOT-FAIL ' + file + ' ' + e.message.split('\n')[0]));
          const m = scheme === 'light' ? await metrics(page, width) : {};
          console.log(JSON.stringify({ p, width, scheme, status: r ? r.status() : 0, url: page.url().replace(baseURL, ''), errs: errs.length, ...m }));
        }
        await ctx.close();
      }
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error('capture: ' + e.message); process.exit(1); });
