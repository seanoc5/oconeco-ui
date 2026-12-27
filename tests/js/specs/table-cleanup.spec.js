// Browser specs for HTMX swap DOM/observer cleanup across table-expand.js, hover-card.js,
// table-search.js, panel.js, busy-dialog.js, and undo-toast.js (oconeco-ui#303).
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const read = (p) => fs.readFileSync(p);

function deskFragment(gen) {
  return `<div id="desk-wrap">
  <section id="panel-a" data-panel>
    <div data-panel-band><button type="button" data-panel-toggle aria-expanded="true" aria-controls="panel-a-body">Panel A</button></div>
    <div id="panel-a-body" data-panel-body>
      <table id="desk-t1" data-table-expand="kit" data-gen="${gen}">
        <tbody>
          <tr id="desk-t1-row-1" tabindex="0" data-expanded="false">
            <td><button type="button" data-table-expand-toggle aria-expanded="false">&gt;</button>
              <a id="hc-trigger-1" href="#r1" data-hover-card-trigger="hover-card-1">Item ${gen}.1</a>
              <div id="hover-card-1" class="hidden" popover="auto">Hover card ${gen}.1</div>
            </td>
            <td class="cell">Row one (gen ${gen})</td>
          </tr>
          <tr id="desk-t1-detail-row-1" class="hidden"><td colspan="2">
            Detail ${gen}.1
            <table id="nested-t" data-table-expand="inline" data-gen="${gen}">
              <tbody>
                <tr id="nested-t-row-1" tabindex="0"><td><div data-hover-card-clip>Nested table row ${gen}</div></td></tr>
              </tbody>
            </table>
          </td></tr>
        </tbody>
      </table>
      <table id="desk-t2" data-table-expand="inline" data-gen="${gen}">
        <tbody>
          <tr id="desk-t2-row-1" tabindex="0">
            <td><button type="button" data-table-expand-toggle data-expand-cue aria-expanded="false">&gt;</button></td>
            <td><div id="clip-${gen}" class="clip" style="max-width:80px;overflow:hidden;white-space:nowrap" data-hover-card-trigger="desk-t2-clip-card" data-hover-card-clip>Very long truncated inline cell text for generation ${gen} that exceeds eighty pixels</div></td>
          </tr>
        </tbody>
      </table>
      <div id="desk-t2-clip-card" class="hidden" data-hover-card-clip-card popover="auto"></div>
      <form id="row-action-form" hx-post="/swap?gen=${gen + 1}" hx-target="#desk-wrap" hx-swap="outerHTML">
        <button id="row-submit" type="submit">Refresh</button>
      </form>
      <div data-table-search data-table-search-url="/suggest">
        <input id="desk-search" data-table-search-input type="search" role="combobox" aria-expanded="false">
        <div data-table-search-list role="listbox" hidden></div>
        <div data-table-search-status></div>
      </div>
    </div>
  </section>
</div>`;
}

async function serve(page, htmxDir) {
  const htmxJs = read(path.join(NODE_MODULES, htmxDir, 'dist/htmx.js'));
  const tinykeysJs = read(path.join(NODE_MODULES, 'tinykeys/dist/tinykeys.umd.js'));
  await page.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    const h = route.request().headers();
    const ok = (body, type = 'text/html', extraHeaders = {}) =>
      route.fulfill({ status: 200, contentType: type, body, headers: { 'cache-control': 'no-store', ...extraHeaders } });

    if (u.pathname === '/htmx.js') return ok(htmxJs, 'text/javascript');
    if (u.pathname === '/tinykeys.js') return ok(tinykeysJs, 'text/javascript');
    if (u.pathname.startsWith('/oconeco/js/')) {
      return ok(read(path.join(LIB, path.basename(u.pathname))), 'text/javascript');
    }
    if (u.pathname === '/suggest') {
      return ok('<div role="option" data-href="/hit-1"><span data-suggest-title>Hit one</span></div>');
    }
    if (u.pathname === '/swap') {
      const gen = parseInt(u.searchParams.get('gen') || '2', 10);
      if (u.searchParams.get('empty') === '1') {
        return ok('<div id="desk-wrap"><p id="desk-empty">No tables</p></div>');
      }
      return ok(deskFragment(gen));
    }
    if (u.pathname === '/page') {
      const gen = parseInt(u.searchParams.get('gen') || '1', 10);
      if (h['hx-request'] && !h['hx-boosted'] && !h['hx-history-restore-request']) {
        return ok(deskFragment(gen));
      }
      return ok(`<!doctype html><html><head><meta charset="utf-8"><title>cleanup</title>
<style>.hidden{display:none}</style>
<script src="/htmx.js"></script>
<script src="/tinykeys.js"></script>
<script src="/oconeco/js/keymap.js" defer></script>
<script src="/oconeco/js/toast.js" defer></script>
<script src="/oconeco/js/undo-toast.js" defer></script>
<script src="/oconeco/js/busy-dialog.js" defer></script>
<script src="/oconeco/js/panel.js" defer></script>
<script src="/oconeco/js/filters.js" defer></script>
<script src="/oconeco/js/settings.js" defer></script>
<script src="/oconeco/js/display-mode.js" defer></script>
<script src="/oconeco/js/text-annotate.js" defer></script>
<script src="/oconeco/js/hover-card.js" defer></script>
<script src="/oconeco/js/table-search.js" defer></script>
<script src="/oconeco/js/table-expand.js" defer></script>
</head><body>
${deskFragment(gen)}
<table id="static-t" data-table-expand="kit">
  <tbody><tr id="static-t-row-1" tabindex="0"><td>Static row</td></tr></tbody>
</table>
</body></html>`);
    }
    return route.fulfill({ status: 404, body: 'not found' });
  });
}

test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => { throw e; });
  await page.addInitScript(() => {
    window.__roStats = {
      observeCalls: [],
      unobserveCalls: [],
      liveTargets: new Set(),
    };
    const origObserve = ResizeObserver.prototype.observe;
    const origUnobserve = ResizeObserver.prototype.unobserve;
    const origDisconnect = ResizeObserver.prototype.disconnect;
    ResizeObserver.prototype.observe = function (target, options) {
      window.__roStats.observeCalls.push({ id: target.id, gen: target.getAttribute('data-gen'), target });
      window.__roStats.liveTargets.add(target);
      return origObserve.call(this, target, options);
    };
    ResizeObserver.prototype.unobserve = function (target) {
      window.__roStats.unobserveCalls.push({
        id: target.id,
        gen: target.getAttribute('data-gen'),
        watchedAttrAtUnobserve: target.getAttribute('data-table-expand-watched'),
        target,
      });
      window.__roStats.liveTargets.delete(target);
      return origUnobserve.call(this, target);
    };
    ResizeObserver.prototype.disconnect = function () {
      window.__roStats.liveTargets.clear();
      return origDisconnect.call(this);
    };
  });

  await serve(page, testInfo.project.metadata.htmxDir);
  await page.goto(`${ORIGIN}/page?gen=1`);
  const want = testInfo.project.name === 'firefox' ? '2.0.11' : testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);
  await expect(page.locator('#desk-t1')).toHaveAttribute('data-table-expand-watched', 'true');
  await expect(page.locator('#desk-t2')).toHaveAttribute('data-table-expand-watched', 'true');
  await expect(page.locator('#nested-t')).toHaveAttribute('data-table-expand-watched', 'true');
  await expect(page.locator('#static-t')).toHaveAttribute('data-table-expand-watched', 'true');
});

test('repeated HTMX outerHTML polling swaps unobserve every detached table once and retain zero detached ResizeObserver targets', async ({ page }) => {
  for (let nextGen = 2; nextGen <= 4; nextGen++) {
    await page.click('#row-submit');
    await expect(page.locator('#desk-t1')).toHaveAttribute('data-gen', String(nextGen));
    await expect(page.locator('#desk-t1')).toHaveAttribute('data-table-expand-watched', 'true');
    await expect(page.locator('#desk-t2')).toHaveAttribute('data-table-expand-watched', 'true');
    await expect(page.locator('#nested-t')).toHaveAttribute('data-table-expand-watched', 'true');
  }

  const report = await page.evaluate(() => {
    const live = Array.from(window.__roStats.liveTargets);
    return {
      unobserved: window.__roStats.unobserveCalls.map((c) => `${c.id}@${c.gen}`),
      anyWatchedAttrRemainingOnUnobserved: window.__roStats.unobserveCalls.some(
        (c) => c.target.dataset.tableExpandWatched !== undefined
      ),
      liveCount: live.length,
      liveIds: live.map((el) => `${el.id}@${el.getAttribute('data-gen') || 'static'}`),
      anyDetachedLiveTarget: live.some((el) => !el.isConnected),
    };
  });

  // 3 swaps x 3 watched tables inside #desk-wrap = 9 exact unobserve calls (no duplicates from recursive cleanUpElement).
  expect(report.unobserved).toEqual([
    'desk-t1@1', 'nested-t@1', 'desk-t2@1',
    'desk-t1@2', 'nested-t@2', 'desk-t2@2',
    'desk-t1@3', 'nested-t@3', 'desk-t2@3',
  ]);
  expect(report.anyWatchedAttrRemainingOnUnobserved).toBe(false);
  expect(report.anyDetachedLiveTarget).toBe(false);
  expect(report.liveCount).toBe(4);
  expect(report.liveIds).toEqual(['static-t@static', 'desk-t1@4', 'nested-t@4', 'desk-t2@4']);
});

test('htmx:beforeCleanupElement directly on a single watched table unobserves only that table and clears dataset.tableExpandWatched', async ({ page }) => {
  const result = await page.evaluate(() => {
    const t2 = document.getElementById('desk-t2');
    window.htmx.trigger(t2, 'htmx:beforeCleanupElement');
    const watchedAfter = t2.dataset.tableExpandWatched;
    t2.remove();
    const live = Array.from(window.__roStats.liveTargets);
    return {
      watchedAfter,
      unobserved: window.__roStats.unobserveCalls.map((c) => `${c.id}@${c.gen}`),
      liveIds: live.map((el) => el.id),
      anyDetached: live.some((el) => !el.isConnected),
    };
  });

  expect(result.watchedAfter).toBeUndefined();
  expect(result.unobserved).toEqual(['desk-t2@1']);
  expect(result.liveIds).toEqual(['desk-t1', 'nested-t', 'static-t']);
  expect(result.anyDetached).toBe(false);
});

test('outerHTML swap while a row, hover card, and table-search dropdown are open pops stale Escape layers and cleans up cleanly', async ({ page }) => {
  // 1. Open row 1 in desk-t1 (pushes table-expand.desk-t1 layer).
  await page.click('#desk-t1-row-1 [data-table-expand-toggle]');
  await expect(page.locator('#desk-t1-detail-row-1')).toBeVisible();

  // 2. Open table-search suggestions (pushes table-search:desk-search layer).
  await page.fill('#desk-search', 'hit');
  await expect(page.locator('[data-table-search-list]')).toBeVisible();

  // 3. Open the cut-off clip hover card in desk-t2 (pushes hover-card.desk-t2-clip-card layer).
  await page.locator('#desk-t2-row-1').focus();
  await page.keyboard.press('i');
  await expect(page.locator('#desk-t2-clip-card')).toBeVisible();

  // 4. Trigger an HTMX outerHTML swap of #desk-wrap (gen 2). HTMX inserts the new hidden
  // #desk-t2-clip-card BEFORE running htmx:beforeCleanupElement on the old #desk-wrap.
  await page.evaluate(() => {
    window.htmx.ajax('GET', '/swap?gen=2', { target: '#desk-wrap', swap: 'outerHTML' });
  });
  await expect(page.locator('#desk-t1')).toHaveAttribute('data-gen', '2');
  // Row 1 expansion is restored on gen 2, while the old hover card and old search dropdown are gone.
  await expect(page.locator('#desk-t1-detail-row-1')).toBeVisible();
  await expect(page.locator('#desk-t2-clip-card')).toBeHidden();

  // A single Escape must immediately collapse the restored expanded row on gen 2 (proving neither
  // hover-card nor table-search left a stale layer ahead of it on window.keymap).
  await page.keyboard.press('Escape');
  await expect(page.locator('#desk-t1-detail-row-1')).toBeHidden();

  // Re-open row 1, then swap #desk-wrap to an empty state with no #desk-t1 at all:
  // htmx:afterSettle drops the orphaned table-expand.desk-t1 layer too.
  await page.click('#desk-t1-row-1 [data-table-expand-toggle]');
  await expect(page.locator('#desk-t1-detail-row-1')).toBeVisible();
  await page.evaluate(() => {
    window.htmx.ajax('GET', '/swap?empty=1', { target: '#desk-wrap', swap: 'outerHTML' });
  });
  await expect(page.locator('#desk-empty')).toBeVisible();

  const liveAfterEmpty = await page.evaluate(() => {
    const live = Array.from(window.__roStats.liveTargets);
    return {
      liveIds: live.map((el) => el.id),
      anyDetached: live.some((el) => !el.isConnected),
    };
  });
  expect(liveAfterEmpty.liveIds).toEqual(['static-t']);
  expect(liveAfterEmpty.anyDetached).toBe(false);
});

test('undo-toast outerHTML replacement fires cleanup so watched tables inside the undone card are unobserved', async ({ page }) => {
  await page.route(`${ORIGIN}/undo-desk`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: deskFragment(9) })
  );

  await page.evaluate(() => {
    document.body.dispatchEvent(
      new CustomEvent('undo-toast', {
        bubbles: true,
        detail: { message: 'Removed item', undoUrl: '/undo-desk', undoVals: {}, target: '#desk-wrap' },
      })
    );
  });
  await page.click('[data-toast-action]');
  await expect(page.locator('#desk-t1')).toHaveAttribute('data-gen', '9');

  const check = await page.evaluate(() => {
    const live = Array.from(window.__roStats.liveTargets);
    return {
      unobserved: window.__roStats.unobserveCalls.map((c) => `${c.id}@${c.gen}`),
      anyDetached: live.some((el) => !el.isConnected),
    };
  });
  expect(check.unobserved).toEqual(['desk-t1@1', 'nested-t@1', 'desk-t2@1']);
  expect(check.anyDetached).toBe(false);
});

test('cache-hit Back history restore un-watches outgoing tables and re-observes restored snapshot tables', async ({ page }) => {
  await page.evaluate(() => {
    const link = document.createElement('a');
    link.id = 'go-gen-2';
    link.href = '/page?gen=2';
    link.setAttribute('hx-get', '/page?gen=2');
    link.setAttribute('hx-target', '#desk-wrap');
    link.setAttribute('hx-swap', 'outerHTML');
    link.setAttribute('hx-push-url', 'true');
    link.textContent = 'Next';
    document.getElementById('desk-wrap').appendChild(link);
    window.htmx.process(link);
  });

  await page.click('#go-gen-2');
  await expect(page.locator('#desk-t1')).toHaveAttribute('data-gen', '2');

  const cacheMiss = await page.evaluate(() => new Promise((resolve) => {
    document.body.addEventListener('htmx:historyRestore', (e) => resolve(!!(e.detail && e.detail.cacheMiss)), { once: true });
    history.back();
  }));
  expect(cacheMiss).toBe(false);
  await expect(page.locator('#desk-t1')).toHaveAttribute('data-gen', '1');

  const afterRestore = await page.evaluate(() => {
    const live = Array.from(window.__roStats.liveTargets);
    return {
      liveIds: live.map((el) => `${el.id}@${el.getAttribute('data-gen') || 'static'}`).sort(),
      anyDetached: live.some((el) => !el.isConnected),
      restoredT1Observed: window.__roStats.liveTargets.has(document.getElementById('desk-t1')),
      restoredT2Observed: window.__roStats.liveTargets.has(document.getElementById('desk-t2')),
    };
  });
  expect(afterRestore.anyDetached).toBe(false);
  expect(afterRestore.restoredT1Observed).toBe(true);
  expect(afterRestore.restoredT2Observed).toBe(true);
  expect(afterRestore.liveIds).toEqual(['desk-t1@1', 'desk-t2@1', 'nested-t@1', 'static-t@static']);
});

test('ancillary module cleanup: hover timer outliving swap, filters debounce, settings MutationObserver, and text-annotate container', async ({ page }) => {
  // 1. Arm hover-card's 400ms open timer on #clip-1, then swap immediately before 400ms
  // (using synthetic mouseenter so the pointer does not hover the newly swapped-in #clip-2):
  // the detached trigger's late timer must not open the newly swapped-in clip card.
  await page.evaluate(() => {
    document.getElementById('clip-1').dispatchEvent(new MouseEvent('mouseenter'));
    window.htmx.ajax('GET', '/swap?gen=2', { target: '#desk-wrap', swap: 'outerHTML' });
  });
  await expect(page.locator('#desk-t1')).toHaveAttribute('data-gen', '2');
  await page.waitForTimeout(500);
  await expect(page.locator('#desk-t2-clip-card')).toBeHidden();

  // 2. filters.js debounce timer cancelled on htmx:beforeCleanupElement;
  // 3. settings.js MutationObserver disconnected on htmx:beforeCleanupElement;
  // 4. text-annotate.js open popover closed and state cleared when its container is cleaned up.
  const ancillary = await page.evaluate(async () => {
    let moDisconnections = 0;
    const origDisconnect = MutationObserver.prototype.disconnect;
    MutationObserver.prototype.disconnect = function () {
      moDisconnections++;
      return origDisconnect.call(this);
    };

    const host = document.createElement('div');
    host.id = 'ancillary-host';
    host.innerHTML = `
      <form id="f-form" data-filters-form data-filters-panel="f-panel">
        <input id="f-q" name="q" type="text" value="">
      </form>
      <div id="s-root" data-settings-root>
        <input data-settings-filter type="search">
        <div data-setting-row data-setting-overridden="true">Row</div>
      </div>
      <div id="text-annotate-pop" popover="manual">
        <span data-ta-quote></span><span data-ta-source></span><span data-ta-status></span>
        <button type="button" data-ta-action="BOOST">Boost</button>
        <form data-ta-note-form hidden><textarea></textarea></form>
      </div>
      <div id="ta-doc" data-annotatable data-annotate-url="/annotate" data-annotate-notice="1" data-annotate-doc="d1">
        Some annotatable sample text here.
      </div>
    `;
    document.body.appendChild(host);
    document.body.dispatchEvent(new CustomEvent('htmx:load', { bubbles: true, detail: { elt: host } }));

    let filterApplies = 0;
    const form = document.getElementById('f-form');
    form.addEventListener('filters:apply', () => { filterApplies++; });
    const fq = document.getElementById('f-q');
    fq.value = 'abc';
    fq.dispatchEvent(new Event('input', { bubbles: true }));

    // Open text-annotate on #ta-doc
    const taDoc = document.getElementById('ta-doc');
    const range = document.createRange();
    range.selectNodeContents(taDoc);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    const opened = window.textAnnotate.annotateFromKey();

    // Clean up host via htmx:beforeCleanupElement and remove it before filters' 300ms timer fires.
    window.htmx.trigger(host, 'htmx:beforeCleanupElement');
    const openAfterCleanup = window.textAnnotate.isOpen();
    host.remove();

    await new Promise((r) => setTimeout(r, 380));
    return { opened, openAfterCleanup, filterApplies, moDisconnections };
  });

  expect(ancillary.opened).toBe(true);
  expect(ancillary.openAfterCleanup).toBe(false);
  expect(ancillary.filterApplies).toBe(0);
  expect(ancillary.moDisconnections).toBeGreaterThanOrEqual(1);
});
