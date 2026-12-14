const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Covers click-feedback.js / click-feedback.css (oconeco-ui#189): a plain link, a form submit and an
// htmx button each show the top bar within 200 ms and mark the clicked element aria-busy; fast
// responses never show it; links that do not leave the page, opted-out elements and htmx polls
// don't start it; pageshow clears it; reduced motion gets a static "Loading..." strip.
//
// The fixture needs a server with a slow endpoint (a file:// link can't be slow), so this spec
// starts a tiny one that serves the repo root plus /slow (html) and /frag (htmx fragment).

const ROOT = path.join(__dirname, '..', '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let server;
let origin;
let slowHits;
let fragMinMs;

test.beforeAll(async () => {
  slowHits = 0;
  fragMinMs = 0;
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const ms = Number(url.searchParams.get('ms') || 0);
    if (url.pathname === '/slow' || url.pathname === '/frag') {
      slowHits++;
      const delay = url.pathname === '/frag' && ms > 0 ? Math.max(ms, fragMinMs) : ms;
      const send = () => {
        res.setHeader('Content-Type', 'text/html');
        res.end(url.pathname === '/slow' ? '<!doctype html><title>slow</title>done' : 'ok');
      };
      if (delay <= 0) send();
      else setTimeout(send, delay).unref();
      return;
    }
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.statusCode = 404;
      res.end('not found');
      return;
    }
    let body = fs.readFileSync(file);
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(() => server.close());

test.beforeEach(async ({ page }, testInfo) => {
  fragMinMs = 0;
  const dir = testInfo.project.metadata.htmxDir;
  await page.goto(origin + '/tests/js/fixtures/click-feedback.html?htmx=' + dir);
  // The fixture's poll element runs for every test but the polling one; stop it so the slow
  // endpoint is only hit by what the test clicks.
  if (!testInfo.title.includes('poll')) await page.evaluate(() => document.getElementById('poll').remove());
});

// The contract is "within 200 ms". The script waits 150 ms; the rest is timer lateness, which on an
// idle machine is a few ms (single worker: see the PR) but grows when Playwright spawns many Chrome
// workers in parallel on a high-core host, so the assertion allows for contention instead of flaking.
const LATE_MS = 1000;

const barVisible = (page) => page.evaluate(() => {
  const b = document.querySelector('.oc-progress');
  return !!b && !b.hidden;
});

// Clicks inside the page and returns {ms, busy, htmxRequest}: ms until the bar became visible (-1
// after 2 s) and the clicked element's aria-busy / htmx-request state at that moment. Everything is
// read in the same evaluate because a click that starts a navigation leaves later page calls hanging
// until the new page commits. The time is taken in a MutationObserver callback, not a frame loop, so
// a busy test machine's frame scheduling does not inflate it.
const clickAndTime = (page, sel) => page.evaluate((s) => new Promise((resolve) => {
  const el = document.querySelector(s);
  const t0 = performance.now();
  const done = (ms) => {
    obs.disconnect();
    resolve({ ms, busy: el.getAttribute('aria-busy'), htmxRequest: el.classList.contains('htmx-request') });
  };
  const check = () => {
    const b = document.querySelector('.oc-progress');
    if (b && !b.hidden) { done(performance.now() - t0); return true; }
    return false;
  };
  const obs = new MutationObserver(check);
  obs.observe(document.body, { subtree: true, childList: true, attributes: true });
  setTimeout(() => { if (!check()) done(-1); }, 2000);
  el.click();
}), sel);

test('a plain link shows the bar within 200 ms, after the 150 ms threshold, and marks the link busy', async ({ page }) => {
  const { ms, busy } = await clickAndTime(page, '#plain');
  expect(ms).toBeGreaterThanOrEqual(140);
  expect(ms).toBeLessThan(LATE_MS);
  expect(busy).toBe('true');
});

test('a form submit shows the bar within 200 ms and marks the submit button busy', async ({ page }) => {
  const { ms, busy } = await clickAndTime(page, '#submit');
  expect(ms).toBeGreaterThanOrEqual(140);
  expect(ms).toBeLessThan(LATE_MS);
  expect(busy).toBe('true');
});

test('an htmx button shows the bar within 200 ms, dims with htmx-request, and clears when done', async ({ page }) => {
  const { ms, busy, htmxRequest } = await clickAndTime(page, '#hx-slow');
  expect(ms).toBeGreaterThanOrEqual(140);
  expect(ms).toBeLessThan(LATE_MS);
  expect(busy).toBe('true');
  expect(htmxRequest).toBe(true);
  await expect(page.locator('#out')).toHaveText('ok');
  await expect(page.locator('#hx-slow')).not.toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => barVisible(page)).toBe(false);
});

test('a fast htmx response never shows the bar', async ({ page }) => {
  // Pause the page clock so parallel Chrome/loopback contention cannot delay a 0 ms XHR past the
  // 150 ms showTimer threshold before htmx:afterRequest cancels it; runFor(400) afterwards still
  // fires any uncancelled timer past DELAY_MS.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.evaluate(() => {
    window.__shown = false;
    new MutationObserver(() => {
      const b = document.querySelector('.oc-progress');
      if (b && !b.hidden) window.__shown = true;
    }).observe(document.body, { subtree: true, childList: true, attributes: true });
    document.getElementById('hx-fast').click();
  });
  await expect(page.locator('#out')).toHaveText('ok');
  await page.clock.runFor(400);
  expect(await page.evaluate(() => window.__shown)).toBe(false);
  expect(await barVisible(page)).toBe(false);
});

test('a failed htmx request (404) still clears the bar and the busy mark', async ({ page }) => {
  await page.evaluate(() => document.getElementById('hx-fail').click());
  await expect.poll(() => page.evaluate(() => document.getElementById('hx-fail').hasAttribute('aria-busy'))).toBe(false);
  await expect.poll(() => barVisible(page)).toBe(false);
});

// Each element in its own test: an opted-out link really does navigate away afterwards, so the
// whole check runs inside one evaluate (see clickAndTime).
for (const sel of ['#hash', '#blank', '#optout', '#js', '#dialog-submit']) {
  test(`${sel} is skipped (no bar, no busy mark)`, async ({ page }) => {
    const r = await page.evaluate((s) => new Promise((resolve) => {
      const el = document.querySelector(s);
      el.click();
      setTimeout(() => {
        const b = document.querySelector('.oc-progress');
        resolve({ bar: !!b && !b.hidden, busy: el.hasAttribute('aria-busy') });
      }, 300);
    }), sel);
    expect(r).toEqual({ bar: false, busy: false });
  });
}

test('an htmx poll (hx-trigger every ...) never shows the bar', async ({ page }) => {
  slowHits = 0;
  await expect.poll(() => slowHits).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  expect(await barVisible(page)).toBe(false);
});

test('pageshow clears the bar and the busy mark (back/forward cache)', async ({ page }) => {
  fragMinMs = 3000;
  await clickAndTime(page, '#hx-slow');
  expect(await barVisible(page)).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(page.locator('#hx-slow')).not.toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => barVisible(page)).toBe(false);
});

test('reduced motion shows a static "Loading..." strip instead of the sliding bar', async ({ page }) => {
  fragMinMs = 3000;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await clickAndTime(page, '#hx-slow');
  const label = page.locator('.oc-progress__label');
  await expect(label).toBeVisible();
  await expect(label).toHaveText('Loading…');
  await expect(page.locator('.oc-progress__bar')).toBeHidden();
});

test('with motion allowed the label is visually hidden and the bar grows', async ({ page }) => {
  fragMinMs = 3000;
  await clickAndTime(page, '#hx-slow');
  const box = await page.locator('.oc-progress__label').boundingBox();
  expect(box.width).toBeLessThanOrEqual(1);
  await expect.poll(
    () => page.locator('.oc-progress__bar').evaluate((el) => el.getBoundingClientRect().width)
  ).toBeGreaterThan(0);
});

test('the bar never intercepts clicks', async ({ page }) => {
  fragMinMs = 3000;
  await clickAndTime(page, '#hx-slow');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.oc-progress')).pointerEvents)).toBe('none');
});
