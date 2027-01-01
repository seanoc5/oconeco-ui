// Compact job progress (oconeco-ui#483): polling pauses while the job's own detail card is open,
// and keyboard focus on Stop survives a poll swap. The fixture's block mirrors the template.
const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const FIXTURE = '/tests/js/fixtures/job-progress-compact.html';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
// Same filter string as JobProgress.compactPollTrigger (asserted in JobProgressFragmentTest), 1 s instead of 5 s.
const POLL = `hx-get="/job-poll" hx-trigger="every 1s [!this.querySelector('[popover]:not(.hidden)')]" hx-target="#job-1" hx-swap="outerHTML"`;
const INTERVAL_MS = 1000;

let server;
let origin;
let hits;     // poll requests served
let swaps;    // version counter put into each response
let finished; // the server-side job has finished: polls now return the terminal fragment

function block(html) {
  return html.slice(html.indexOf('<!--frag-->') + 11, html.indexOf('<!--/frag-->'));
}
function fill(tpl, v) {
  const label = finished ? 'Done' : 'Running';
  return tpl.replace(/{{v}}/g, String(v)).replace(/{{label}}/g, label)
    .replace(/{{state}}/g, finished ? 'succeeded' : 'running').replace('{{poll}}', finished ? '' : POLL);
}

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const fixture = fs.readFileSync(path.join(ROOT, FIXTURE), 'utf8');
    if (url.pathname === '/job-poll') {
      hits++;
      res.setHeader('Content-Type', 'text/html');
      res.end(fill(block(fixture), ++swaps));
      return;
    }
    if (url.pathname === FIXTURE) {
      res.setHeader('Content-Type', 'text/html');
      res.end(fixture.replace(block(fixture), fill(block(fixture), 0)));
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
  hits = 0; swaps = 0; finished = false;
  // Served by the spec's server at the fixture path (the poll URL is absolute and the script paths relative).
  await page.goto(origin + FIXTURE + '?htmx=' + testInfo.project.metadata.htmxDir);
});

async function openCard(page) {
  await page.hover('#job-1-state');
  await expect(page.locator('#job-1-detail')).toBeVisible(); // hover opens it after ~400 ms
}

test('an open detail card is not swapped away by polling; polling resumes once it closes', async ({ page }) => {
  // Sanity: with the card closed the poll does swap.
  await expect.poll(() => hits, { timeout: 5000 }).toBeGreaterThan(0);

  await openCard(page);
  const hitsAtOpen = hits;
  const versionAtOpen = await page.getAttribute('#job-1', 'data-version');
  await page.waitForTimeout(INTERVAL_MS * 2.5); // more than two poll intervals
  await expect(page.locator('#job-1-detail')).toBeVisible();
  expect(hits).toBe(hitsAtOpen);
  expect(await page.getAttribute('#job-1', 'data-version')).toBe(versionAtOpen);

  await page.mouse.move(600, 400); // pointer away: the card closes after the grace period
  await expect(page.locator('#job-1-detail')).toBeHidden();
  await expect.poll(() => hits, { timeout: 5000 }).toBeGreaterThan(hitsAtOpen);
  await expect.poll(() => page.getAttribute('#job-1', 'data-version'), { timeout: 5000 }).not.toBe(versionAtOpen);
});

test('a job that finishes while its card is open shows the final state after the card closes', async ({ page }) => {
  await openCard(page);
  finished = true;
  await page.waitForTimeout(INTERVAL_MS * 2.5);
  await expect(page.locator('#job-1-detail')).toBeVisible();
  await expect(page.locator('#job-1-state')).toHaveText('Running'); // nothing swapped yet

  await page.mouse.move(600, 400);
  await expect(page.locator('#job-1-state')).toHaveText('Done', { timeout: 5000 });
  expect(await page.getAttribute('#job-1', 'data-job-state')).toBe('succeeded');
  expect(await page.getAttribute('#job-1', 'hx-get')).toBeNull(); // the terminal render stops polling
});

test('keyboard focus on Stop survives a poll swap', async ({ page }) => {
  await page.focus('#job-1-stop');
  const v0 = await page.getAttribute('#job-1', 'data-version');
  await expect.poll(() => page.getAttribute('#job-1', 'data-version'), { timeout: 5000 }).not.toBe(v0);
  expect(await page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('job-1-stop');
});
