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
const POLL = `hx-get="/job-poll" hx-trigger="every 1s [!this.querySelector('[popover]:not(.hidden), [data-hover-card-opening]')]" hx-target="#job-1" hx-swap="outerHTML"`;
const INTERVAL_MS = 1000;

let server;
let origin;
let hits;     // poll requests served
let swaps;    // version counter put into each response
let bare;     // the initial page is served without the poll attributes (the fake-clock test attaches them itself)
let gate;     // when set, /job-poll waits for it (lets a test land a response at a chosen moment)
let openGate;
let finished; // the server-side job has finished: polls now return the terminal fragment

function block(html) {
  return html.slice(html.indexOf('<!--frag-->') + 11, html.indexOf('<!--/frag-->'));
}
function fill(tpl, v) {
  const label = finished ? 'Done' : 'Running';
  return tpl.replace(/{{v}}/g, String(v)).replace(/{{label}}/g, label)
    .replace(/{{state}}/g, finished ? 'succeeded' : 'running').replace('{{poll}}', finished || bare ? '' : POLL);
}

test.beforeAll(async () => {
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const fixture = fs.readFileSync(path.join(ROOT, FIXTURE), 'utf8');
    if (url.pathname === '/job-poll') {
      hits++;
      if (gate) await gate;
      res.setHeader('Content-Type', 'text/html');
      res.end(fill(block(fixture), ++swaps));
      return;
    }
    if (url.pathname === '/next') { // the page a push-url navigation goes to (Back test)
      res.setHeader('Content-Type', 'text/html');
      res.end('<p id="next-page">next page</p>');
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
  hits = 0; swaps = 0; finished = false; gate = null;
  const fake = testInfo.title.includes('[fake clock]');
  bare = fake;
  if (fake) await page.clock.install();
  // Served by the spec's server at the fixture path (the poll URL is absolute and the script paths relative).
  await page.goto(origin + FIXTURE + '?htmx=' + testInfo.project.metadata.htmxDir);
  bare = false;
  if (fake) await page.clock.pauseAt(Date.now() + 60000); // time now moves only when the test says so
});

async function openCard(page) {
  // Hover right after a swap: the next tick is then a full second away, longer than the ~400 ms open
  // delay, so this helper never races a tick. (The race itself is the fake-clock test's subject.)
  // (waitForFunction polls every frame; expect.poll backs off to 1 s steps and would hover at the next tick.)
  const v = await page.getAttribute('#job-1', 'data-version');
  await page.waitForFunction((old) => document.getElementById('job-1').dataset.version !== old, v, { timeout: 5000 });
  await page.waitForSelector('#job-1-state[data-hover-card-bound]'); // hover-card.js rebinds at htmx's settle step, after the swap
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

test('[fake clock] a poll tick during the 400 ms hover delay is skipped, so its late response cannot close the card', async ({ page }) => {
  // Mechanism (measured, see PR): with a filter that only looks at an already-open card, a tick that
  // fires while the open timer is still pending sends a request; the response lands after the card
  // opened, the swap removes it, and the new state word gets no mouseenter (pointer not moving), so
  // the card stays closed. CI saw exactly that: the card never became visible.
  gate = new Promise((r) => { openGate = r; }); // hold the poll response until the card is open
  // Attach the poll at a known fake time T0: its first tick is at T0 + 1000 ms.
  await page.evaluate((attrs) => {
    const el = document.getElementById('job-1');
    for (const [k, v] of attrs) el.setAttribute(k, v);
    window.htmx.process(el);
  }, [...POLL.matchAll(/(hx-[a-z]+)="([^"]*)"/g)].map((m) => [m[1], m[2].replace(/&#39;/g, "'")]));
  await page.clock.runFor(800);                 // 200 ms before the first tick
  await page.hover('#job-1-state');              // starts the 400 ms open timer
  await page.clock.runFor(300);                 // tick at 1000 ms fires 200 ms into the hover; open timer (+400) still pending
  await page.clock.runFor(200);                 // open timer fires: the card opens
  await expect(page.locator('#job-1-detail')).toBeVisible();
  openGate();                                   // the response (if a request was sent) arrives now
  await page.waitForTimeout(300);
  await page.clock.runFor(100);                 // htmx swap and settle timers
  expect(hits).toBe(0);                         // the tick was skipped: the pointer is on the state word
  await expect(page.locator('#job-1-detail')).toBeVisible();
});

// oconeco-ui#486: the pause is the ~400 ms open delay plus the time the card is open, nothing longer.
// It used to read `:hover`, which outlives Escape under a still mouse and stays after a tap on a phone.
test('Escape closes the card under a still mouse and polling resumes without moving the mouse', async ({ page }) => {
  await openCard(page);
  const hitsAtOpen = hits;
  const versionAtOpen = await page.getAttribute('#job-1', 'data-version');
  await page.keyboard.press('Escape');            // the pointer stays on the state word
  await expect(page.locator('#job-1-detail')).toBeHidden();
  expect(await page.evaluate(() => document.querySelector('#job-1-state').matches(':hover'))).toBe(true); // still hovered
  await expect.poll(() => hits, { timeout: 5000 }).toBeGreaterThan(hitsAtOpen);
  await expect.poll(() => page.getAttribute('#job-1', 'data-version'), { timeout: 5000 }).not.toBe(versionAtOpen);
});

test.describe('touch', () => {
  test.use({ hasTouch: true });

  test('after a tap opened the card and it closed, a sticky :hover does not keep polling paused', async ({ page }) => {
    const v = await page.getAttribute('#job-1', 'data-version');
    await page.waitForFunction((old) => document.getElementById('job-1').dataset.version !== old, v, { timeout: 5000 });
    await page.waitForSelector('#job-1-state[data-hover-card-bound]');
    await page.tap('#job-1-state');
    await expect(page.locator('#job-1-detail')).toBeVisible();
    await page.keyboard.press('Escape');          // card closed; the browser keeps :hover on the word after a tap
    await expect(page.locator('#job-1-detail')).toBeHidden();
    expect(await page.evaluate(() => document.querySelector('#job-1-state').matches(':hover'))).toBe(true);
    const hitsNow = hits;
    await expect.poll(() => hits, { timeout: 5000 }).toBeGreaterThan(hitsNow);
  });
});

test('[fake clock] the opening flag lasts the 400 ms delay only, and leaving cancels it', async ({ page }) => {
  await page.hover('#job-1-state');
  await expect(page.locator('#job-1-state')).toHaveAttribute('data-hover-card-opening', '');
  await page.clock.runFor(450);
  await expect(page.locator('#job-1-detail')).toBeVisible();
  await expect(page.locator('#job-1-state')).not.toHaveAttribute('data-hover-card-opening', '');
  await page.keyboard.press('Escape');
  await page.mouse.move(600, 400);
  await page.mouse.move(5, 5);
  await page.hover('#job-1-state');
  await page.mouse.move(600, 400);                // leave before the delay ends: the flag is cleared at once
  await expect(page.locator('#job-1-state')).not.toHaveAttribute('data-hover-card-opening', '');
});

// oconeco-ui#486 review: htmx snapshots the page during the open delay, so the history copy carries the flag
// with no timer behind it. After Back the flag must not keep the job's polling paused.
test('Back restore clears a stale opening flag copied into the history snapshot, so polling is not paused', async ({ page }) => {
  await page.waitForSelector('#job-1-state[data-hover-card-bound]');
  await page.evaluate(() => {
    const t = document.getElementById('job-1-state');
    t.setAttribute('data-hover-card-opening', ''); // what a snapshot taken mid-delay holds
    document.dispatchEvent(new CustomEvent('htmx:historyRestore', { bubbles: true, detail: {} }));
  });
  await expect(page.locator('#job-1-state')).not.toHaveAttribute('data-hover-card-opening', '');
  const hitsNow = hits;
  await expect.poll(() => hits, { timeout: 5000 }).toBeGreaterThan(hitsNow);
});

test('bindAll drops an opening flag that has no pending timer (a trigger swapped in carrying it)', async ({ page }) => {
  await page.waitForSelector('#job-1-state[data-hover-card-bound]');
  await page.evaluate(() => {
    const t = document.getElementById('job-1-state');
    delete t.dataset.hoverCardBound;               // as after a restore that re-runs the binding
    t.setAttribute('data-hover-card-opening', '');
    window.htmx.process(document.getElementById('job-1'));
    document.body.dispatchEvent(new CustomEvent('htmx:load', { bubbles: true, detail: { elt: document.getElementById('job-1') } }));
  });
  await expect(page.locator('#job-1-state')).not.toHaveAttribute('data-hover-card-opening', '');
});

// oconeco-ui#493: htmx saves the page for Back while a card is open. The saved copy keeps the card without
// its hidden class, although after the restore it is not showing, and polling would stay paused on it.
async function leaveAndGoBack(page) {
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'go-next';
    b.setAttribute('hx-get', '/next');
    b.setAttribute('hx-target', 'main');
    b.setAttribute('hx-push-url', 'true');
    document.body.appendChild(b);
    window.htmx.process(b);
  });
  await page.evaluate(() => document.getElementById('go-next').click()); // not page.click: the open card may cover it
  await expect(page.locator('#next-page')).toBeAttached();
  await page.mouse.move(600, 400); // the pointer goes to the Back button, not left over the state word (hover would reopen the card)
  await page.evaluate(() => new Promise((resolve) => {
    document.body.addEventListener('htmx:historyRestore', () => resolve(), { once: true });
    history.back();
  }));
  await expect(page.locator('#job-1')).toBeAttached();
}

test('Back after leaving with the card open restores it closed, so polling is not paused', async ({ page }) => {
  await openCard(page);
  await leaveAndGoBack(page);
  await page.waitForSelector('#job-1-state[data-hover-card-bound]');
  await expect(page.locator('#job-1-detail')).toHaveClass(/hidden/);
  expect(await page.evaluate(() => document.querySelectorAll('[popover]:not(.hidden)').length)).toBe(0);
  const hitsNow = hits;
  await expect.poll(() => hits, { timeout: 5000 }).toBeGreaterThan(hitsNow);
});

test('a card restored by Back opens again on hover and closes on Escape', async ({ page }) => {
  await openCard(page);
  await leaveAndGoBack(page);
  await page.waitForSelector('#job-1-state[data-hover-card-bound]');
  await page.hover('#job-1-state');
  await expect(page.locator('#job-1-detail')).toBeVisible();
  await expect(page.locator('#job-1-detail')).not.toHaveClass(/hidden/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#job-1-detail')).toBeHidden();
  await expect(page.locator('#job-1-detail')).toHaveClass(/hidden/);
});
