const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Covers static/oconeco/js/htmx-resilience.js + css/htmx-resilience.css (oconeco-ui#264):
//   1. Slow-swap dimming (>350 ms) keeps existing rows/content visible at 60% opacity with
//      aria-busy="true", zero layout collapse/jump, reduced-motion support, and clean cooperation
//      with click-feedback.js (no fifth indicator, no aria-busy conflict).
//   2. Inline panel error + Retry card on 500 / network failure: compact --bad/--bad-soft card,
//      plain-language sentence (never dumps raw JSON), copyable error code/timestamp, GET retry
//      replays automatically, non-GET retry re-triggers the original element so confirmation still
//      runs, valid table-target placement, and 422 validation swaps are preserved.
//   3. Optimistic toggles (data-optimistic-toggle): immediate flip on click for state pills,
//      checkboxes, and form-wrapped toggles; automatic rollback + error toast on 500; commit on 200.
//   4. Double-load guard and cleanup of timers/state on htmx:beforeCleanupElement.

const ROOT = path.join(__dirname, '..', '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

let server;
const openSockets = new Set();
let origin;
let state;

function resetServerState() {
  state = {
    flakyGetCalls: 0,
    flakyGetFailUntil: 1,
    flakyTbodyCalls: 0,
    flakyTbodyFailUntil: 1,
    flakyPostCalls: 0,
    flakyPostFailUntil: 1,
    togglePillStatus: 500,
    togglePillDelayMs: 200,
    toggleCheckboxStatus: 500,
    toggleFormStatus: 500,
    lastGetQuery: null,
    bodyReceived: [],
    pillStored: false,
    pillWrites: [],
    pillHold: false, // true: pill answers wait in pillHeld until the test releases them
    pillHeld: [],
  };
}

test.beforeAll(async () => {
  resetServerState();
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const ms = Number(url.searchParams.get('ms') || 0);

    const respond = (status, body, contentType = 'text/html', extraHeaders = {}) => {
      const send = () => {
        res.writeHead(status, { 'Content-Type': contentType, ...extraHeaders });
        res.end(body);
      };
      if (ms > 0) setTimeout(send, ms).unref();
      else send();
    };

    if (url.pathname === '/table-rows') {
      respond(
        200,
        '<table><thead><tr><th>Name</th><th>Status</th></tr></thead>' +
          '<tbody><tr><td>Delta</td><td>Loaded</td></tr><tr><td>Epsilon</td><td>Loaded</td></tr></tbody></table>'
      );
      return;
    }

    if (url.pathname === '/self-frag') {
      respond(200, '<p>Updated self-panel content</p>');
      return;
    }

    if (url.pathname === '/flaky-get') {
      state.flakyGetCalls += 1;
      state.lastGetQuery = url.search;
      if (state.flakyGetCalls <= state.flakyGetFailUntil) {
        respond(
          500,
          JSON.stringify({ error: 'NullPointerException', secretStack: 'at Foo.java:42' }),
          'application/json',
          { 'X-Request-Id': 'req-500-abc' }
        );
      } else {
        respond(200, '<div data-panel-band><h2 id="err-panel-title">Activity</h2></div><div id="err-panel-body" data-panel-body><p class="recovered-ok">Recovered panel data.</p></div>');
      }
      return;
    }

    if (url.pathname === '/drop-conn') {
      req.socket.destroy();
      return;
    }

    if (url.pathname === '/flaky-tbody') {
      state.flakyTbodyCalls += 1;
      if (state.flakyTbodyCalls <= state.flakyTbodyFailUntil) {
        respond(503, '{"raw":"service unavailable"}', 'application/json');
      } else {
        respond(200, '<tr><td>Recovered row</td></tr>');
      }
      return;
    }

    if (url.pathname === '/flaky-post') {
      state.flakyPostCalls += 1;
      if (state.flakyPostCalls <= state.flakyPostFailUntil) {
        respond(500, '{"error":"sync failed"}', 'application/json');
      } else {
        respond(200, '<p class="post-ok">Sync complete.</p>');
      }
      return;
    }

    if (url.pathname === '/val-422') {
      respond(422, '<p class="validation-msg">Name is required.</p>');
      return;
    }

    if (url.pathname === '/toggle-pill') {
      const delay = state.togglePillDelayMs;
      const send = () => {
        res.writeHead(state.togglePillStatus, { 'Content-Type': 'text/plain' });
        res.end(state.togglePillStatus === 200 ? 'ok' : '{"error":"db down"}');
      };
      if (delay > 0) setTimeout(send, delay).unref();
      else send();
      return;
    }

    // Real-server pill endpoints for the double-click rule (oconeco-ui#378). The stored value
    // changes the moment the request ARRIVES, then the answer is delayed, as a real handler with a
    // slow database would behave. A client abort does not undo a write the server already made.
    //   /flip-pill: "flip it" (the unsafe shape under hx-sync replace)
    //   /set-pill:  "store exactly this value" (the safe shape; reads `on` from the body)
    if (url.pathname === '/flip-pill' || url.pathname === '/set-pill') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        if (url.pathname === '/flip-pill') {
          state.pillStored = !state.pillStored;
        } else {
          state.pillStored = new URLSearchParams(Buffer.concat(chunks).toString()).get('on') === 'true';
        }
        state.pillWrites.push(state.pillStored);
        const answer = () => {
          if (res.destroyed) return;
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end('ok');
        };
        if (state.pillHold) state.pillHeld.push(answer);
        else setTimeout(answer, 400).unref();
      });
      return;
    }

    // Real-server endpoints for non-empty-body optimistic toggles: each reads the WHOLE request
    // body first, so the upload has finished before the failure (page.route cannot model this).
    if (url.pathname === '/stall-body' || url.pathname === '/reset-body' || url.pathname === '/hang-body') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        state.bodyReceived.push(Buffer.concat(chunks).toString());
        if (url.pathname === '/reset-body') {
          req.socket.destroy();
        } else if (url.pathname === '/stall-body') {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.write('x'); // headers + one byte, then never finish
        } // /hang-body: never answer at all
      });
      return;
    }

    if (url.pathname === '/toggle-checkbox') {
      respond(state.toggleCheckboxStatus, state.toggleCheckboxStatus === 200 ? 'ok' : 'fail', 'text/plain');
      return;
    }

    if (url.pathname === '/toggle-form') {
      if (state.toggleFormStatus === 200) {
        respond(
          200,
          '<div id="setting-row"><button id="form-pill-toggle" type="submit" class="ui-badge ui-badge-neutral" aria-pressed="false" aria-label="Auto index" data-optimistic-toggle data-on-label="Enabled" data-off-label="Disabled">Disabled</button></div>'
        );
      } else {
        respond(500, 'error', 'text/plain');
      }
      return;
    }

    if (url.pathname === '/replace-cleanup') {
      respond(200, '<div id="cleanup-replaced"><p>Swapped replacement</p></div>');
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

  server.on('connection', (sock) => {
    openSockets.add(sock);
    sock.on('close', () => openSockets.delete(sock));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = 'http://127.0.0.1:' + server.address().port;
});

test.afterAll(() => {
  openSockets.forEach((sock) => sock.destroy()); // stalled responses would keep close() waiting
  server.close();
});

test.beforeEach(async ({ page }, testInfo) => {
  resetServerState();
  const dir = testInfo.project.metadata.htmxDir;
  await page.goto(origin + '/tests/js/fixtures/htmx-resilience.html?htmx=' + dir);
});

// ---- 1. Slow-swap dimming --------------------------------------------------------------------

test('slow-swap dimming dims table container at ~60% opacity with aria-busy without layout collapse', async ({ page }) => {
  const panel = page.locator('#table-panel');
  const beforeBox = await panel.boundingBox();
  expect(beforeBox.height).toBeGreaterThan(60);

  await page.click('#btn-slow-table');

  // Wait for slow threshold (~350ms) while 600ms request is still in flight.
  await expect(panel).toHaveClass(/oc-swap-dimmed/, { timeout: 1500 });
  await expect(panel).toHaveAttribute('aria-busy', 'true');

  // Existing rows remain visible and opacity settles to 0.6 without collapsing or jumping layout.
  await expect(panel).toContainText('Alpha');
  await expect.poll(
    () => panel.evaluate((el) => parseFloat(getComputedStyle(el).opacity)),
    { timeout: 1000 }
  ).toBeCloseTo(0.6, 1);

  const duringBox = await panel.boundingBox();
  expect(Math.abs(duringBox.height - beforeBox.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(duringBox.width - beforeBox.width)).toBeLessThanOrEqual(1);

  // After settle, new rows appear and dimming + aria-busy clear cleanly.
  await expect(panel).toContainText('Delta', { timeout: 2500 });
  await expect(panel).not.toHaveClass(/oc-swap-dimmed/);
  await expect(panel).not.toHaveAttribute('aria-busy', 'true');
});

test('fast HTMX response never flickers slow-swap dimming', async ({ page }) => {
  await page.evaluate(() => {
    window.__dimSeen = false;
    new MutationObserver(() => {
      if (document.getElementById('table-panel').classList.contains('oc-swap-dimmed')) {
        window.__dimSeen = true;
      }
    }).observe(document.getElementById('table-panel'), { attributes: true, attributeFilter: ['class'] });
  });

  await page.click('#btn-fast-table');
  await expect(page.locator('#table-panel')).toContainText('Delta');
  await page.waitForTimeout(450);

  expect(await page.evaluate(() => window.__dimSeen)).toBe(false);
  await expect(page.locator('#table-panel')).not.toHaveClass(/oc-swap-dimmed/);
});

test('data-no-dim opts a request out of slow-swap dimming', async ({ page }) => {
  await page.click('#btn-nodim');
  await page.waitForTimeout(450);
  await expect(page.locator('#table-panel')).not.toHaveClass(/oc-swap-dimmed/);
  await expect(page.locator('#table-panel')).toContainText('Delta', { timeout: 2000 });
});

test('cooperates with click-feedback on self-targeting elements without fighting over aria-busy', async ({ page }) => {
  const selfPanel = page.locator('#self-panel');
  await selfPanel.click();

  // click-feedback marks the trigger aria-busy immediately; htmx-resilience adds dimming at 350ms
  // without claiming ownership of aria-busy.
  await expect(selfPanel).toHaveAttribute('aria-busy', 'true');
  await expect(selfPanel).toHaveClass(/oc-swap-dimmed/, { timeout: 1500 });

  await expect(selfPanel).toContainText('Updated self-panel content', { timeout: 2500 });
  await expect(selfPanel).not.toHaveClass(/oc-swap-dimmed/);
  await expect(selfPanel).not.toHaveAttribute('aria-busy', 'true');
});

test('prefers-reduced-motion disables dimming transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('#btn-slow-table');
  const panel = page.locator('#table-panel');
  await expect(panel).toHaveClass(/oc-swap-dimmed/, { timeout: 1500 });
  const duration = await panel.evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration).toBe('0s');
});

// ---- 2. Inline panel error + Retry card ------------------------------------------------------

test('HTTP 500 renders compact inline error card without raw JSON and Retry replays GET to recover', async ({ page }) => {
  await page.click('#btn-fail-get');

  const card = page.locator('#err-panel-body [data-oc-resilience-error]');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('role', 'alert');

  // Panel header band and existing content stay intact (never kills the page).
  await expect(page.locator('#err-panel-title')).toHaveText('Activity');
  await expect(page.locator('#err-panel-body .existing-content')).toBeVisible();

  // Plain-language sentence, never raw JSON or stack trace.
  const msg = card.locator('[data-oc-resilience-message]');
  await expect(msg).toContainText('server ran into a problem');
  await expect(card).not.toContainText('NullPointerException');
  await expect(card).not.toContainText('Foo.java');

  // Copyable error code includes HTTP 500, X-Request-Id, and UTC timestamp.
  const code = card.locator('[data-oc-resilience-code]');
  const codeText = await code.textContent();
  expect(codeText).toMatch(/^HTTP 500 · req-500-abc · \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);

  // Copy button copies error details and gives feedback.
  await page.evaluate(() => {
    window.__copied = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (t) => {
          window.__copied = t;
          return Promise.resolve();
        },
      },
    });
  });
  await card.locator('[data-oc-resilience-copy]').click();
  await expect(card.locator('[data-oc-resilience-copy]')).toHaveText('Copied');
  expect(await page.evaluate(() => window.__copied)).toBe(codeText);

  // Uses theme --bad / --bad-soft tokens (matches computed token colors).
  const colorsMatch = await card.evaluate((el) => {
    const cs = getComputedStyle(el);
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--bad-soft)';
    probe.style.borderColor = 'var(--bad)';
    document.body.appendChild(probe);
    const ps = getComputedStyle(probe);
    const sameBg = cs.backgroundColor === ps.backgroundColor;
    const sameBorder = cs.borderTopColor === ps.borderTopColor;
    probe.remove();
    return { sameBg, sameBorder };
  });
  expect(colorsMatch).toEqual({ sameBg: true, sameBorder: true });

  // Clicking Retry replays GET with the original query string and recovers on 200.
  await card.locator('[data-oc-resilience-retry]').click();
  await expect(page.locator('#err-panel .recovered-ok')).toHaveText('Recovered panel data.');
  await expect(page.locator('[data-oc-resilience-error]')).toHaveCount(0);
  expect(state.flakyGetCalls).toBe(2);
  expect(state.lastGetQuery).toBe('?topic=alpha');
});

test('network error (htmx:sendError) renders inline error card with NET_ERR code', async ({ page }) => {
  await page.click('#btn-fail-net');
  const card = page.locator('#err-panel-body [data-oc-resilience-error]');
  await expect(card).toBeVisible();
  await expect(card.locator('[data-oc-resilience-message]')).toContainText('Could not reach the server');
  await expect(card.locator('[data-oc-resilience-code]')).toContainText('NET_ERR · ');
});

test('failing tbody target places error card before the table (valid DOM) and clears on Retry', async ({ page }) => {
  await page.click('#btn-fail-tbody');

  // Card sits immediately before #flaky-table, NOT inside <tbody>.
  await expect(page.locator('#flaky-tbody [data-oc-resilience-error]')).toHaveCount(0);
  const card = page.locator('#tbody-section [data-oc-resilience-error]');
  await expect(card).toBeVisible();
  await expect(page.locator('#flaky-tbody')).toContainText('Initial row');

  await card.locator('[data-oc-resilience-retry]').click();
  await expect(page.locator('#flaky-tbody')).toContainText('Recovered row');
  await expect(page.locator('#tbody-section [data-oc-resilience-error]')).toHaveCount(0);
});

test('non-GET Retry re-triggers the original element so confirmation still applies', async ({ page }) => {
  // Initial POST runs through confirmation (allowed) and fails with 500.
  await page.click('#btn-fail-post');
  const card = page.locator('#post-target [data-oc-resilience-error]');
  await expect(card).toBeVisible();
  expect(state.flakyPostCalls).toBe(1);
  expect(await page.evaluate(() => window.__confirmCalls)).toBe(1);

  // If confirmation is declined, clicking Retry MUST NOT replay POST directly.
  await page.evaluate(() => { window.__confirmAllow = false; });
  await card.locator('[data-oc-resilience-retry]').click();
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__confirmCalls)).toBe(2);
  expect(state.flakyPostCalls).toBe(1);
  await expect(card).toBeVisible();

  // When confirmation is accepted, Retry re-triggers original button and recovers on 200.
  await page.evaluate(() => { window.__confirmAllow = true; });
  await card.locator('[data-oc-resilience-retry]').click();
  await expect(page.locator('#post-target .post-ok')).toHaveText('Sync complete.');
  await expect(page.locator('#post-target [data-oc-resilience-error]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__confirmCalls)).toBe(3);
  expect(state.flakyPostCalls).toBe(2);
});

test('422 validation fragment swap is not clobbered by an inline resilience error card', async ({ page }) => {
  await page.click('#btn-422');
  await expect(page.locator('#val-target .validation-msg')).toHaveText('Name is required.');
  await expect(page.locator('#val-target [data-oc-resilience-error]')).toHaveCount(0);
});

// ---- 3. Optimistic toggles with rollback -----------------------------------------------------

test('optimistic state pill flips immediately on click and rolls back with error toast on 500', async ({ page }) => {
  state.togglePillStatus = 500;
  state.togglePillDelayMs = 250;

  const pill = page.locator('#pill-toggle');
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
  await expect(pill).toHaveText('Off');

  await pill.click();

  // Immediately flipped before the 250ms server 500 arrives.
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect(pill).toHaveText('On');
  await expect(pill).toHaveClass(/ui-badge-ok/);
  await expect(pill).toHaveAttribute('data-optimistic-pending', 'true');

  // After 500 returns: rolled back cleanly + error toast shown + no inline error card injected.
  await expect(pill).toHaveAttribute('aria-pressed', 'false', { timeout: 2000 });
  await expect(pill).toHaveText('Off');
  await expect(pill).toHaveClass(/ui-badge-neutral/);
  await expect(pill).not.toHaveClass(/ui-badge-ok/);
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true');
  await expect(page.locator('[data-oc-resilience-error]')).toHaveCount(0);

  // Toast API on main rendered an error toast.
  await expect(page.locator('#toast-container')).toContainText('Could not update Routing opt-in');
});

test('optimistic state pill commits flipped state on 200 without error toast', async ({ page }) => {
  state.togglePillStatus = 200;
  state.togglePillDelayMs = 80;

  const pill = page.locator('#pill-toggle');
  await pill.click();

  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect(pill).toHaveText('On');
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true', { timeout: 2000 });
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect(pill).toHaveClass(/ui-badge-ok/);
  await expect(page.locator('#toast-container')).toHaveCount(0);
});

test('optimistic checkbox and form-wrapped pill roll back with error toast on 500', async ({ page }) => {
  const cb = page.locator('#checkbox-toggle');
  await expect(cb).not.toBeChecked();
  await cb.click();
  await expect(cb).not.toBeChecked({ timeout: 2000 });
  await expect(page.locator('#toast-container')).toContainText('Could not update Email digest');

  const formPill = page.locator('#form-pill-toggle');
  await expect(formPill).toHaveAttribute('aria-pressed', 'true');
  await expect(formPill).toHaveText('Enabled');
  await formPill.click();
  await expect(formPill).toHaveAttribute('aria-pressed', 'true', { timeout: 2000 });
  await expect(formPill).toHaveText('Enabled');
  await expect(page.locator('#toast-container')).toContainText('Could not update Auto index');
});

test('submitting a form via another button never flips a toggle pill inside the same form', async ({ page }) => {
  const pill = page.locator('#unrelated-pill');
  await page.locator('#save-btn').click();
  // The 500 surfaces as an inline error card, not as a toggle rollback toast.
  await expect(page.locator('#save-form-note .oc-resilience-error, .oc-resilience-error').first()).toBeVisible({ timeout: 2000 });
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect(pill).toHaveText('On');
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true');
  await expect(page.locator('#toast-container')).toHaveCount(0);
});

// ---- 4. Double-load guard & cleanup ----------------------------------------------------------

test('double-loading htmx-resilience.js does not register duplicate listeners', async ({ page }) => {
  await page.addScriptTag({
    url: origin + '/oconeco-ui-lib/src/main/resources/static/oconeco/js/htmx-resilience.js',
  });

  await page.click('#btn-fail-get');
  await expect(page.locator('#err-panel-body [data-oc-resilience-error]')).toHaveCount(1);
});

test('swapping out an element cleans up active timers and tracked state', async ({ page }) => {
  await page.click('#btn-cleanup-slow');
  const beforeStats = await page.evaluate(() => window.OconecoHtmxResilience._stats());
  expect(beforeStats.activeRequests).toBeGreaterThanOrEqual(1);

  await page.click('#btn-cleanup-swap');
  await expect(page.locator('#cleanup-replaced')).toContainText('Swapped replacement');

  const afterStats = await page.evaluate(() => window.OconecoHtmxResilience._stats());
  expect(afterStats.activeRequests).toBe(0);
  expect(afterStats.dimmedTargets).toBe(0);
});

test('inline error card uses theme tokens cleanly in dark (night) theme', async ({ page }, testInfo) => {
  const dir = testInfo.project.metadata.htmxDir;
  await page.goto(origin + '/tests/js/fixtures/htmx-resilience.html?htmx=' + dir + '&theme=night');
  await page.click('#btn-fail-get');

  const card = page.locator('#err-panel-body [data-oc-resilience-error]');
  await expect(card).toBeVisible();
  const colors = await card.evaluate((el) => {
    const cs = getComputedStyle(el);
    const probe = document.createElement('div');
    probe.style.backgroundColor = 'var(--bad-soft)';
    probe.style.borderColor = 'var(--bad)';
    probe.style.color = 'var(--ink)';
    document.body.appendChild(probe);
    const ps = getComputedStyle(probe);
    const res = {
      bgMatch: cs.backgroundColor === ps.backgroundColor,
      borderMatch: cs.borderTopColor === ps.borderTopColor,
      inkMatch: cs.color === ps.color,
    };
    probe.remove();
    return res;
  });
  expect(colors).toEqual({ bgMatch: true, borderMatch: true, inkMatch: true });
});

test('aborting an in-flight optimistic request restores the toggle without an error toast', async ({ page }) => {
  const pill = page.locator('#pill-toggle');
  await page.route('**/toggle-pill', () => {}); // never answer: request stays in flight
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
  await pill.click();
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await pill.evaluate((el) => window.htmx.trigger(el, 'htmx:abort'));
  await expect(pill).toHaveAttribute('aria-pressed', 'false', { timeout: 2000 });
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true');
  await expect(page.locator('#toast-container')).toHaveCount(0);
});

// ---- Optimistic toggle with a non-empty body, against a real server --------------------------
// The request body has been fully received by the server before the failure, so the upload's own
// abort/error events never fire: only htmx's xhr-level events (afterRequest, then sendAbort /
// sendError / timeout) report it. page.route cannot model this.

async function addBodyToggle(page, path, extra = '', sync = '') {
  await page.evaluate(({ path, extra, sync }) => {
    const b = document.createElement('button');
    b.id = 'body-toggle';
    b.type = 'button';
    b.className = 'ui-badge ui-badge-neutral';
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', 'Body toggle');
    b.setAttribute('data-optimistic-toggle', '');
    b.setAttribute('hx-post', path);
    b.setAttribute('hx-swap', 'none');
    b.setAttribute('hx-vals', '{"on":"true"}');
    if (extra) b.setAttribute('hx-request', extra);
    if (sync) b.setAttribute('hx-sync', sync);
    b.textContent = 'Off';
    document.getElementById('toggles-section').appendChild(b);
    window.htmx.process(b);
  }, { path, extra, sync });
  return page.locator('#body-toggle');
}

test('abort after the server received the request body rolls the toggle back silently', async ({ page }) => {
  const pill = await addBodyToggle(page, '/stall-body');
  await pill.click();
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => state.bodyReceived.length).toBe(1);
  expect(state.bodyReceived[0]).toContain('on=true');
  await page.waitForTimeout(150);
  await pill.evaluate((el) => window.htmx.trigger(el, 'htmx:abort'));
  await expect(pill).toHaveAttribute('aria-pressed', 'false', { timeout: 2000 });
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true');
  await expect(page.locator('#toast-container')).toHaveCount(0);
});

test('a newer request on the same toggle owns the state when the older one is aborted', async ({ page }) => {
  // hx-sync replace: the second click aborts request 1 (its sendAbort fires after request 2 has
  // taken over the toggle), so the older abort must not roll back request 2's flip.
  const pill = await addBodyToggle(page, '/stall-body', '', 'this:replace');
  await pill.click(); // request 1: flips to true
  await expect.poll(() => state.bodyReceived.length).toBe(1);
  await pill.click(); // request 2: aborts request 1, then starts its own optimistic flip
  await expect.poll(() => state.bodyReceived.length).toBe(2);
  // Request 1's abort restores the confirmed state first; request 2 then flips from it. Request 2
  // must keep ownership: still flipped and pending after request 1's abort has fully settled.
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect(pill).toHaveAttribute('data-optimistic-pending', 'true');
  await page.evaluate(() => window.htmx.trigger(document.getElementById('body-toggle'), 'htmx:abort'));
  // Aborting request 2 too restores the confirmed (original) state; never an error toast.
  await expect(pill).toHaveAttribute('aria-pressed', 'false', { timeout: 2000 });
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true');
  await expect(page.locator('#toast-container')).toHaveCount(0);
});

test('connection reset after the request body was sent rolls the toggle back with an error toast', async ({ page }) => {
  const pill = await addBodyToggle(page, '/reset-body');
  await pill.click();
  // Chromium may transparently retry a POST on a reset reused connection: at least one arrival.
  await expect.poll(() => state.bodyReceived.length).toBeGreaterThanOrEqual(1);
  await expect(pill).toHaveAttribute('aria-pressed', 'false', { timeout: 3000 });
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true');
  await expect(page.locator('#toast-container')).toHaveCount(1);
});

test('timeout after the request body was sent rolls the toggle back with an error toast', async ({ page }) => {
  const pill = await addBodyToggle(page, '/hang-body', '{"timeout":400}');
  await pill.click();
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => state.bodyReceived.length).toBe(1);
  await expect(pill).toHaveAttribute('aria-pressed', 'false', { timeout: 4000 });
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true');
  await expect(page.locator('#toast-container')).toHaveCount(1);
});

// ---- Double clicks: the pill must end matching what the server stored (oconeco-ui#378) --------
// Two clicks 120 ms apart on an optimistic pill whose server takes 400 ms to answer. Real server,
// so a cancelled request is one the server may already have handled (page.route cannot model that).

async function addServerPill(page, { path, sync = '', vals = '' }) {
  await page.evaluate(({ path, sync, vals }) => {
    const b = document.createElement('button');
    b.id = 'server-pill';
    b.type = 'button';
    b.className = 'ui-badge ui-badge-neutral';
    b.setAttribute('aria-pressed', 'false');
    b.setAttribute('aria-label', 'Server pill');
    b.setAttribute('data-optimistic-toggle', '');
    b.setAttribute('hx-post', path);
    b.setAttribute('hx-swap', 'none');
    if (sync) b.setAttribute('hx-sync', sync);
    if (vals) b.setAttribute('hx-vals', vals);
    b.textContent = 'Off';
    document.getElementById('toggles-section').appendChild(b);
    window.htmx.process(b);
  }, { path, sync, vals });
  return page.locator('#server-pill');
}

// The documented explicit-value pattern: the posted value is the opposite of what the pill shows
// when the click arrives. hx-vals is read before the optimistic flip, and a replaced request has
// already been rolled back by then, so the pill reads its last confirmed state.
const EXPLICIT_VALS = "js:{on: document.getElementById('server-pill').getAttribute('aria-pressed') !== 'true'}";

// No fixed delays: answers are held by the server until the test releases them, so the two
// requests overlap by construction (issue #496: 120 ms / 400 ms timers raced on slow runners).
// The second click waits until the server has recorded the first write, so a browser cancelling
// request 1 before the server read it cannot hide the hazard. `expectedWrites` is how many writes
// the server must have recorded before the answers are released.
async function doubleClickAndSettle(page, pill, expectedWrites = 2) {
  state.pillHold = true;
  await pill.click();
  await expect.poll(() => state.pillWrites.length, { timeout: 4000 }).toBe(1);
  await pill.click();
  // Release whatever is held until the pill settles (a queued second request only arrives after
  // the first answer, so the writes cannot be waited for before releasing).
  await expect
    .poll(
      async () => {
        state.pillHeld.splice(0).forEach((answer) => answer());
        const pending = await pill.getAttribute('data-optimistic-pending');
        return pending !== 'true' && state.pillWrites.length === expectedWrites;
      },
      { timeout: 4000 }
    )
    .toBe(true);
  expect(state.pillHeld).toEqual([]);
}

test('two quick clicks on a flip pill with the default sync end matching the server', async ({ page }) => {
  const pill = await addServerPill(page, { path: '/flip-pill' });
  await doubleClickAndSettle(page, pill);
  expect(state.pillWrites).toEqual([true, false]);
  expect(state.pillStored).toBe(false);
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
  await expect(pill).toHaveText('Off');
});

test('two quick clicks on an explicit-value pill with hx-sync replace end matching the server', async ({ page }) => {
  const pill = await addServerPill(page, { path: '/set-pill', sync: 'this:replace', vals: EXPLICIT_VALS });
  await doubleClickAndSettle(page, pill);
  // The second click replaces the first request; the first was already rolled back to Off, so the
  // pill asks for On again. Both requests say "store On": idempotent, so cancelling is harmless.
  expect(state.pillWrites).toEqual([true, true]);
  expect(state.pillStored).toBe(true);
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  await expect(pill).toHaveText('On');
  await expect(page.locator('#toast-container')).toHaveCount(0);
});

test('a single click on an explicit-value pill posts the wanted value and the pill matches', async ({ page }) => {
  const pill = await addServerPill(page, { path: '/set-pill', sync: 'this:replace', vals: EXPLICIT_VALS });
  await pill.click();
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true', { timeout: 4000 });
  expect(state.pillStored).toBe(true);
  await expect(pill).toHaveAttribute('aria-pressed', 'true');
  // And back off again.
  await pill.click();
  await expect(pill).not.toHaveAttribute('data-optimistic-pending', 'true', { timeout: 4000 });
  expect(state.pillStored).toBe(false);
  await expect(pill).toHaveAttribute('aria-pressed', 'false');
});

// Pins the hazard the docs warn about: "flip it" plus hx-sync replace can leave the pill showing
// the opposite of the server. Kept as a documented-failure test so a change in htmx or in the
// resilience script that fixes or worsens it is noticed.
test('flip pill with hx-sync replace can end opposite to the server (documented hazard)', async ({ page }) => {
  const pill = await addServerPill(page, { path: '/flip-pill', sync: 'this:replace' });
  await doubleClickAndSettle(page, pill);
  // Both flips reached the server (true then false), so the hazard is real and not a lost request.
  expect(state.pillWrites).toEqual([true, false]);
  const shown = (await pill.getAttribute('aria-pressed')) === 'true';
  expect(shown).not.toBe(state.pillStored);
});
