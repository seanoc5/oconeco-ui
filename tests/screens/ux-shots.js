#!/usr/bin/env node
// UX screenshots of a running OconEco app behind Keycloak, for layout review.
// Dev tooling only; nothing here ships in oconeco-ui-lib.
//
//   node ux-shots.js <baseURL> <path> [<path> ...] [options]
//
//   --out <dir>        where PNGs go (default ./shots/<host>-<port>-<timestamp>)
//   --widths 1440,390  viewport widths; 390 renders as a phone (touch, mobile UA)
//   --schemes light,dark
//   --full             full-page screenshots (default: first screen only)
//   --creds <file>     Keycloak credentials, default ~/.config/oconeco-ux-bot/credentials
//                      (two lines: username=... / password=...; keep it chmod 600)
//   --login-only       just refresh the saved session and exit
//   --login-path <p>   path to visit to trigger Keycloak login (default: /)
//
// If the baseURL is http://, Chrome is launched with --unsafely-treat-insecure-origin-as-secure
// to preserve Secure session cookies (e.g. Keycloak on a LAN host).
//
// The login is saved to auth/<host>-<port>.json (gitignored) and reused until Keycloak
// bounces us again. That same file works as tests/mobile's "storageState".
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

function parseArgs(argv) {
  const opts = { paths: [], widths: [1440, 390], schemes: ['light'], full: false, loginOnly: false,
    creds: path.join(os.homedir(), '.config/oconeco-ux-bot/credentials'), loginPath: '/' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') opts.out = argv[++i];
    else if (a === '--widths') opts.widths = argv[++i].split(',').map(Number);
    else if (a === '--schemes') opts.schemes = argv[++i].split(',');
    else if (a === '--full') opts.full = true;
    else if (a === '--creds') opts.creds = argv[++i];
    else if (a === '--login-only') opts.loginOnly = true;
    else if (a === '--login-path') opts.loginPath = argv[++i];
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else if (!opts.baseURL) opts.baseURL = a.replace(/\/$/, '');
    else opts.paths.push(a);
  }
  if (!opts.baseURL) throw new Error('usage: node ux-shots.js <baseURL> <path> [...] [--widths 1440,390] [--schemes light,dark] [--full] [--login-path <path>]');
  if (!opts.paths.length && !opts.loginOnly) opts.paths = ['/'];
  return opts;
}

function readCreds(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) {
    throw new Error(`no credentials file at ${file} (two lines: username=... and password=...)`);
  }
  const mode = fs.statSync(file).mode & 0o077;
  if (mode) console.warn(`WARN: ${file} is readable by group/others; run: chmod 600 ${file}`);
  const kv = Object.fromEntries(text.split('\n').filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
  if (!kv.username || !kv.password) throw new Error(`${file} needs username= and password= lines`);
  return kv;
}

const isLoginPage = (url) => /\/realms\/[^/]+\/protocol\/openid-connect\/auth|\/login-actions\//.test(url);

async function login(browser, opts, authFile) {
  const { username, password } = readCreds(opts.creds);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(opts.baseURL + opts.loginPath, { waitUntil: 'domcontentloaded' });
  if (isLoginPage(page.url())) {
    await page.fill('#username', username);
    await page.fill('#password', password);
    await Promise.all([page.waitForURL((u) => u.toString().startsWith(opts.baseURL), { timeout: 30000 }),
      page.click('#kc-login')]).catch(async () => {
      const err = await page.locator('#input-error, .kc-feedback-text, .alert-error').first().textContent().catch(() => null);
      throw new Error(`Keycloak login failed${err ? `: ${err.trim()}` : ''} (still at ${page.url()})`);
    });
  }
  fs.mkdirSync(path.dirname(authFile), { recursive: true });
  await ctx.storageState({ path: authFile });
  fs.chmodSync(authFile, 0o600);
  await ctx.close();
  console.log(`session saved: ${authFile}`);
}

function contextOptions(width, scheme, authFile) {
  const { devices } = require('@playwright/test');
  const base = width < 768
    ? { ...devices['iPhone 13'], viewport: { width, height: 844 } }
    : { viewport: { width, height: Math.round(width * 0.625) } };
  delete base.defaultBrowserType; // the device preset asks for webkit; we render in Chrome
  return { ...base, colorScheme: scheme, storageState: authFile };
}

let relogged = false; // survives the one restart in main()
const slug = (p) => (p.replace(/^\/+|\/+$/g, '').replace(/[^A-Za-z0-9._-]+/g, '_') || 'root');

function getLaunchOptions(baseURL) {
  const launchOpts = { channel: 'chrome', headless: true };
  if (baseURL.startsWith('http://')) {
    launchOpts.args = [`--unsafely-treat-insecure-origin-as-secure=${baseURL}`];
  }
  return launchOpts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const u = new URL(opts.baseURL);
  const hostTag = `${u.hostname}-${u.port || (u.protocol === 'https:' ? 443 : 80)}`;
  const authFile = path.join(__dirname, 'auth', `${hostTag}.json`);
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch(getLaunchOptions(opts.baseURL));
  try {
    if (opts.loginOnly || !fs.existsSync(authFile)) await login(browser, opts, authFile);
    if (opts.loginOnly) return;
    const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
    const out = opts.out || path.join(__dirname, 'shots', `${hostTag}-${stamp}`);
    fs.mkdirSync(out, { recursive: true });

    for (const width of opts.widths) for (const scheme of opts.schemes) {
      const ctx = await browser.newContext(contextOptions(width, scheme, authFile));
      const page = await ctx.newPage();
      for (const p of opts.paths) {
        let resp = await page.goto(opts.baseURL + p, { waitUntil: 'networkidle' });
        if (isLoginPage(page.url())) {
          if (relogged) throw new Error(`still redirected to login for ${p} after a fresh login`);
          await ctx.close(); await login(browser, opts, authFile); relogged = true;
          return main(); // restart with the fresh session
        }
        const file = path.join(out, `${slug(p)}--${width}-${scheme}.png`);
        await page.screenshot({ path: file, fullPage: opts.full });
        console.log(`${resp ? resp.status() : '---'} ${file}`);
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
}

if (require.main === module) {
  main().catch((e) => { console.error(`ux-shots: ${e.message}`); process.exit(1); });
} else {
  module.exports = { parseArgs, getLaunchOptions };
}
