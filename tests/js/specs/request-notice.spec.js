const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Covers static/oconeco/js/request-notice.js + css/request-notice.css (oconeco-ui#417): the page-wide
// notice for failed background requests (htmx and fetch). Served over http so the server can really go
// away (the socket is destroyed) and come back, on all three htmx builds.

const ROOT = path.join(__dirname, '..', '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

let server;
const openSockets = new Set();
let origin;
let mode; // 'up' | 'down' | 'signedout' | 'error'

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/ping') {
      if (mode === 'down') return req.socket.destroy(); // no answer at all: the browser sees a network error
      if (mode === 'signedout') { res.writeHead(401, { 'Content-Type': 'text/plain' }); return res.end('no'); }
      if (mode === 'error') { res.writeHead(500, { 'Content-Type': 'text/plain' }); return res.end('boom'); }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      return res.end('pong');
    }
    if (url.pathname === '/hang') return; // never answers: lets a test cancel it
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      return res.end('not found');
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  server.on('connection', (sock) => {
    openSockets.add(sock);
    sock.on('close', () => openSockets.delete(sock));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = 'http://127.0.0.1:' + server.address().port;
});

test.afterAll(() => {
  openSockets.forEach((sock) => sock.destroy());
  server.close();
});

test.beforeEach(async ({ page }, testInfo) => {
  mode = 'up';
  await page.goto(origin + '/tests/js/fixtures/request-notice.html?htmx=' + testInfo.project.metadata.htmxDir);
  // htmx wires itself in its own timer after DOMContentLoaded.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
});

const region = (page) => page.locator('.oc-request-notice');
const notice = (page) => page.locator('.oc-request-notice__bar');
const shown = notice;
const fetchPing = async (page) => {
  await page.evaluate(() => { window.__fetchResult = null; });
  await page.click('#fetch-ping');
  await page.waitForFunction(() => window.__fetchResult && window.__fetchResult !== 'pending');
  return page.evaluate(() => window.__fetchResult);
};

test('the notice is a polite live region that exists, empty, before any failure', async ({ page }) => {
  await expect(region(page)).toHaveAttribute('role', 'status');
  await expect(region(page)).toHaveAttribute('aria-live', 'polite');
  await expect(region(page)).toBeEmpty();
  await page.click('#htmx-ping');
  await expect(page.locator('#out')).toHaveText('pong');
  await expect(notice(page)).toBeHidden();
});

test('htmx: server down shows "Can’t reach the server"; back up clears it on the next success', async ({ page }) => {
  mode = 'down';
  await page.click('#htmx-ping');
  await expect(shown(page)).toHaveText(/Can’t reach the server\./);
  await expect(region(page)).toContainText('Can’t reach the server.'); // what the live region announces
  await expect(shown(page)).toHaveAttribute('data-kind', 'network');
  await expect(page.locator('#out')).toHaveText('idle');
  mode = 'up';
  await page.click('#htmx-ping');
  await expect(page.locator('#out')).toHaveText('pong');
  await expect(notice(page)).toBeHidden();
});

test('fetch: server down shows the notice and the caller still gets the original error; back up clears it', async ({ page }) => {
  mode = 'down';
  expect(await fetchPing(page)).toBe('error:TypeError');
  await expect(shown(page)).toHaveText(/Can’t reach the server\./);
  mode = 'up';
  expect(await fetchPing(page)).toBe('ok:pong');
  await expect(notice(page)).toBeHidden();
});

test('a server error (500) is an answer: it ends a network notice and shows none of its own', async ({ page }) => {
  mode = 'down';
  await page.click('#htmx-ping');
  await expect(shown(page)).toBeVisible();
  mode = 'error';
  expect(await fetchPing(page)).toBe('ok:boom');
  await expect(notice(page)).toBeHidden();
});

for (const via of ['htmx', 'fetch']) {
  test(`${via}: 401 shows "You’re signed out" with a Sign in link; the caller still sees the 401`, async ({ page }) => {
    mode = 'signedout';
    if (via === 'htmx') await page.click('#htmx-ping');
    else expect(await fetchPing(page)).toBe('ok:no');
    await expect(shown(page)).toContainText('You’re signed out.');
    await expect(shown(page).locator('a')).toHaveText('Sign in');
    await expect(shown(page).locator('a')).toHaveAttribute('href', '/login');
    await expect(page.locator('#out')).not.toHaveText('pong');
  });
}

test('signed-out stays until closed: a later success does not hide it', async ({ page }) => {
  mode = 'signedout';
  await page.click('#htmx-ping');
  await expect(shown(page)).toBeVisible();
  mode = 'up';
  await page.click('#htmx-ping');
  await expect(page.locator('#out')).toHaveText('pong');
  await expect(shown(page)).toContainText('signed out');
});

test('one notice at a time: the newest failure replaces the one shown', async ({ page }) => {
  mode = 'down';
  await page.click('#htmx-ping');
  await expect(shown(page)).toHaveAttribute('data-kind', 'network');
  mode = 'signedout';
  await page.click('#htmx-ping');
  await expect(shown(page)).toHaveAttribute('data-kind', 'auth');
  await expect(region(page)).toHaveCount(1);
  await expect(notice(page)).toHaveCount(1);
});

test('cancelled requests are ignored: htmx abort and fetch AbortController', async ({ page }) => {
  await page.click('#htmx-hang');
  await page.evaluate(() => window.htmx.trigger('#htmx-hang', 'htmx:abort'));
  const aborted = await page.evaluate(async () => {
    const c = new AbortController();
    const p = fetch('/hang', { signal: c.signal }).then(() => 'resolved', (e) => e.name);
    c.abort();
    return p;
  });
  expect(aborted).toBe('AbortError');
  // Give a wrongly reported abort time to show.
  await page.waitForTimeout(300);
  await expect(notice(page)).toBeHidden();
});

test('opt-out: data-no-request-notice on the trigger or an ancestor, and fetch oconecoNotice:false', async ({ page }) => {
  mode = 'down';
  await page.click('#htmx-optout');
  await page.click('#htmx-optout-ancestor');
  const result = await page.evaluate(() => fetch('/ping', { oconecoNotice: false }).then(() => 'resolved', (e) => e.name));
  expect(result).toBe('TypeError');
  await page.waitForTimeout(300);
  await expect(notice(page)).toBeHidden();
  await page.click('#htmx-ping'); // control: the same failure on a request that did not opt out does show
  await expect(shown(page)).toBeVisible();
});

test('only same-origin requests count', async ({ page }) => {
  const result = await page.evaluate(() => fetch('http://127.0.0.1:1/').then(() => 'resolved', (e) => e.name));
  expect(result).toBe('TypeError');
  await page.waitForTimeout(300);
  await expect(notice(page)).toBeHidden();
});

test('closing the notice keeps it closed while the outage lasts, and it returns after recovery', async ({ page }) => {
  mode = 'down';
  await page.click('#htmx-ping');
  await shown(page).locator('button[aria-label="Dismiss"]').click();
  await expect(notice(page)).toBeHidden();
  await page.click('#htmx-ping'); // still down: stays closed
  await page.waitForTimeout(200);
  await expect(notice(page)).toBeHidden();
  mode = 'up';
  await page.click('#htmx-ping');
  await expect(page.locator('#out')).toHaveText('pong');
  mode = 'down';
  await page.click('#htmx-ping');
  await expect(shown(page)).toBeVisible();
});

test('signed-out comes back after a network failure that replaced it', async ({ page }) => {
  mode = 'signedout';
  await page.click('#htmx-ping');
  await expect(shown(page)).toHaveAttribute('data-kind', 'auth');
  mode = 'down';
  await page.click('#htmx-ping');
  await expect(shown(page)).toHaveAttribute('data-kind', 'network');
  mode = 'up';
  await page.click('#htmx-ping');
  await expect(page.locator('#out')).toHaveText('pong');
  await expect(shown(page)).toHaveAttribute('data-kind', 'auth');
  await expect(shown(page)).toContainText('signed out');
});

test('a signed-out notice the person closed stays closed after a network failure and recovery', async ({ page }) => {
  mode = 'signedout';
  await page.click('#htmx-ping');
  await shown(page).locator('button[aria-label="Dismiss"]').click();
  await expect(notice(page)).toBeHidden();
  mode = 'down';
  await page.click('#htmx-ping');
  await expect(shown(page)).toHaveAttribute('data-kind', 'network');
  mode = 'up';
  await page.click('#htmx-ping');
  await expect(page.locator('#out')).toHaveText('pong');
  await page.waitForTimeout(200);
  await expect(notice(page)).toBeHidden();
  mode = 'signedout'; // a later 401 is the same signed-out session the person already closed
  await page.click('#htmx-ping');
  await page.waitForTimeout(200);
  await expect(notice(page)).toBeHidden();
});
