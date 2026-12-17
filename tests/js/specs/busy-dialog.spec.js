const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let server;
let origin;
let lastPostBody;
let pollHits;

test.beforeAll(async () => {
  lastPostBody = '';
  pollHits = 0;
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const ms = Number(url.searchParams.get('ms') || 0);
    if (url.pathname === '/slow' || url.pathname === '/frag' || url.pathname === '/fail') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        if (req.method === 'POST') lastPostBody = body;
        if (url.pathname === '/frag' && req.method === 'GET') pollHits++;
        const send = () => {
          if (url.pathname === '/fail') {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'text/html');
            res.end('boom');
            return;
          }
          res.setHeader('Content-Type', 'text/html');
          res.end(url.pathname === '/slow' ? '<!doctype html><title>done</title><p id="landed">done</p>' : 'ok');
        };
        if (ms <= 0) send();
        else setTimeout(send, ms).unref();
      });
      return;
    }
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.statusCode = 404;
      res.end('not found');
      return;
    }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = 'http://127.0.0.1:' + server.address().port;
});

test.afterAll(() => server.close());

test.beforeEach(async ({ page }, testInfo) => {
  lastPostBody = '';
  pollHits = 0;
  const dir = testInfo.project.metadata.htmxDir;
  await page.goto(origin + '/tests/js/fixtures/busy-dialog.html?htmx=' + dir);
  if (!testInfo.title.includes('poll')) {
    await page.evaluate(() => document.getElementById('poll').remove());
  }
});

test('plain form submit opens modal dialog immediately and preserves submitter name/value in POST body', async ({ page }) => {
  const snapshot = await page.evaluate(() => new Promise((resolve) => {
    const btn = document.getElementById('plain-submit');
    btn.click();
    setTimeout(() => {
      const dlg = document.querySelector('[data-oc-busy-dialog]');
      resolve({
        open: Boolean(dlg && dlg.open),
        title: dlg ? dlg.querySelector('[data-busy-title]').textContent : '',
        detail: dlg ? dlg.querySelector('[data-busy-detail-text]').textContent : '',
        disabled: btn.disabled
      });
    }, 30);
  }));
  expect(snapshot.open).toBe(true);
  expect(snapshot.title).toContain('Approving & merging PR on GitHub');
  expect(snapshot.detail).toContain('Checking live PR head commit.');
  expect(snapshot.disabled).toBe(true);
  await expect(page.locator('#landed')).toHaveText('done');
  expect(lastPostBody).toContain('choice=merge');
});

test('multi-submit form uses the clicked submitter message', async ({ page }) => {
  const title = await page.evaluate(() => {
    document.getElementById('btn-rethink').click();
    const dlg = document.querySelector('[data-oc-busy-dialog]');
    return dlg && dlg.open ? dlg.querySelector('[data-busy-title]').textContent : '';
  });
  expect(title).toBe('Asking swarm to rethink…');
  await expect(page.locator('#landed')).toHaveText('done');
});

test('method=dialog form is skipped', async ({ page }) => {
  await page.locator('#dialog-submit').click();
  await expect(page.locator('[data-oc-busy-dialog]')).toHaveCount(0);
});

test('htmx button opens dialog while in-flight, disables button, and closes + re-enables on completion', async ({ page }) => {
  const btn = page.locator('#hx-btn');
  await btn.click();
  const dlg = page.locator('[data-oc-busy-dialog]');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-busy-title]')).toHaveText('Testing GitHub token…');
  await expect(dlg.locator('[data-busy-detail-text]')).toHaveText('Calling /rate_limit');
  await expect(btn).toBeDisabled();
  await expect(page.locator('#out')).toHaveText('ok');
  await expect(dlg).toBeHidden();
  await expect(btn).toBeEnabled();
});

test('htmx multi-submit form reads per-submitter message', async ({ page }) => {
  await page.locator('#hx-sub-b').click();
  const dlg = page.locator('[data-oc-busy-dialog]');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-busy-title]')).toHaveText('Running action B…');
  await expect(page.locator('#out')).toHaveText('ok');
  await expect(dlg).toBeHidden();
});

test('failed htmx request (500) still closes dialog and re-enables button', async ({ page }) => {
  const btn = page.locator('#hx-fail');
  await btn.click();
  const dlg = page.locator('[data-oc-busy-dialog]');
  await expect(dlg).toBeVisible();
  await expect(dlg).toBeHidden();
  await expect(btn).toBeEnabled();
});

test('htmx background poll never opens busy dialog', async ({ page }) => {
  await expect.poll(() => pollHits).toBeGreaterThan(0);
  await expect(page.locator('[data-oc-busy-dialog]')).toHaveCount(0);
});

test('programmatic track() opens and closes on resolve and reject', async ({ page }) => {
  const states = await page.evaluate(async () => {
    let openDuring = false;
    const p1 = new Promise((r) => setTimeout(() => {
      openDuring = Boolean(document.querySelector('[data-oc-busy-dialog]')?.open);
      r('ok');
    }, 40));
    const res = await window.OconecoBusyDialog.track(p1, 'Saving key…');
    const openAfterResolve = Boolean(document.querySelector('[data-oc-busy-dialog]')?.open);

    let caught = false;
    try {
      await window.OconecoBusyDialog.track(Promise.reject(new Error('fail')), 'Failing…');
    } catch (e) {
      caught = true;
    }
    const openAfterReject = Boolean(document.querySelector('[data-oc-busy-dialog]')?.open);
    return { res, openDuring, openAfterResolve, caught, openAfterReject };
  });
  expect(states).toEqual({
    res: 'ok',
    openDuring: true,
    openAfterResolve: false,
    caught: true,
    openAfterReject: false
  });
});

test('slow call shows Still working and Dismiss button after slowMs', async ({ page }) => {
  await page.evaluate(() => {
    let now = 1000;
    window.__now = () => now;
    window.__advance = (ms) => { now += ms; };
    window.__h = window.OconecoBusyDialog.open('Contacting remote server…', { slowMs: 2000, now: window.__now });
  });
  const dlg = page.locator('[data-oc-busy-dialog]');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-busy-slow]')).toBeHidden();
  await expect(dlg.locator('[data-busy-dismiss]')).toBeHidden();

  await page.evaluate(() => { window.__advance(2500); window.__h.update('Contacting remote server…'); });
  await expect(dlg.locator('[data-busy-slow]')).toBeVisible();
  await expect(dlg.locator('[data-busy-dismiss]')).toBeVisible();
  await expect(dlg.locator('[data-busy-elapsed]')).toHaveText('2 s');

  await dlg.locator('[data-busy-dismiss]').click();
  await expect(dlg).toBeHidden();
});

test('data-busy-download shows non-modal corner notice instead of modal dialog', async ({ page }) => {
  await page.locator('#download-link').click();
  await expect(page.locator('[data-oc-busy-dialog]')).toHaveCount(0);
  const notice = page.locator('[data-oc-busy-notice]');
  await expect(notice).toBeVisible();
  await expect(notice.locator('[data-busy-notice-text]')).toHaveText('Building Excel workbook…');
  await notice.locator('[data-busy-notice-dismiss]').click();
  await expect(notice).toBeHidden();
});

test('pageshow clears an open dialog (bfcache safety)', async ({ page }) => {
  await page.evaluate(() => window.OconecoBusyDialog.open('Navigating…'));
  const dlg = page.locator('[data-oc-busy-dialog]');
  await expect(dlg).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(dlg).toBeHidden();
});

test('reduced motion hides spinning ring and shows static glyph', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => window.OconecoBusyDialog.open('Waiting…'));
  const dlg = page.locator('[data-oc-busy-dialog]');
  await expect(dlg.locator('.oc-busy-dialog__spinner')).toBeHidden();
  await expect(dlg.locator('.oc-busy-dialog__static-glyph')).toBeVisible();
});
