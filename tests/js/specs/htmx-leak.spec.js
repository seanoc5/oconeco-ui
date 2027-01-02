// Fast, deterministic HTMX swap registration-symmetry leak regression spec (oconeco-ui#310).
// Wraps ResizeObserver, MutationObserver, IntersectionObserver, setInterval/clearInterval, and
// window/document/body addEventListener/removeEventListener before any oconeco-ui script loads,
// then runs N = 50 real HTMX swaps and asserts zero per-swap accumulation.
const { test, expect } = require('@playwright/test');
const { ORIGIN, serveLeakApp, runHtmxSwaps } = require('../lib/htmx-leak-fixture');

function installRegistrationTracker() {
  const observerTracker = () => ({
    byInstance: new Map(), // observer -> Set<target>
    observeCount: 0,
    unobserveCount: 0,
    disconnectCount: 0,
  });

  const ro = observerTracker();
  const mo = observerTracker();
  const io = observerTracker();

  if (typeof ResizeObserver === 'function') {
    const origObserve = ResizeObserver.prototype.observe;
    const origUnobserve = ResizeObserver.prototype.unobserve;
    const origDisconnect = ResizeObserver.prototype.disconnect;

    ResizeObserver.prototype.observe = function (target, options) {
      let set = ro.byInstance.get(this);
      if (!set) {
        set = new Set();
        ro.byInstance.set(this, set);
      }
      set.add(target);
      ro.observeCount++;
      return origObserve.call(this, target, options);
    };
    ResizeObserver.prototype.unobserve = function (target) {
      const set = ro.byInstance.get(this);
      if (set) {
        set.delete(target);
        if (set.size === 0) ro.byInstance.delete(this);
      }
      ro.unobserveCount++;
      return origUnobserve.call(this, target);
    };
    ResizeObserver.prototype.disconnect = function () {
      ro.byInstance.delete(this);
      ro.disconnectCount++;
      return origDisconnect.call(this);
    };
  }

  if (typeof MutationObserver === 'function') {
    const origObserve = MutationObserver.prototype.observe;
    const origDisconnect = MutationObserver.prototype.disconnect;

    MutationObserver.prototype.observe = function (target, options) {
      let set = mo.byInstance.get(this);
      if (!set) {
        set = new Set();
        mo.byInstance.set(this, set);
      }
      set.add(target);
      mo.observeCount++;
      return origObserve.call(this, target, options);
    };
    MutationObserver.prototype.disconnect = function () {
      mo.byInstance.delete(this);
      mo.disconnectCount++;
      return origDisconnect.call(this);
    };
  }

  if (typeof IntersectionObserver === 'function') {
    const origObserve = IntersectionObserver.prototype.observe;
    const origUnobserve = IntersectionObserver.prototype.unobserve;
    const origDisconnect = IntersectionObserver.prototype.disconnect;

    IntersectionObserver.prototype.observe = function (target) {
      let set = io.byInstance.get(this);
      if (!set) {
        set = new Set();
        io.byInstance.set(this, set);
      }
      set.add(target);
      io.observeCount++;
      return origObserve.call(this, target);
    };
    IntersectionObserver.prototype.unobserve = function (target) {
      const set = io.byInstance.get(this);
      if (set) {
        set.delete(target);
        if (set.size === 0) io.byInstance.delete(this);
      }
      io.unobserveCount++;
      return origUnobserve.call(this, target);
    };
    IntersectionObserver.prototype.disconnect = function () {
      io.byInstance.delete(this);
      io.disconnectCount++;
      return origDisconnect.call(this);
    };
  }

  // Track setInterval / clearInterval (and clearTimeout, which shares the timer ID pool in browsers).
  const activeIntervals = new Map();
  let intervalsCreated = 0;
  let intervalsCleared = 0;
  const origSetInterval = window.setInterval;
  const origClearInterval = window.clearInterval;
  const origClearTimeout = window.clearTimeout;

  window.setInterval = function (fn, delay, ...args) {
    const id = origSetInterval.call(window, fn, delay, ...args);
    activeIntervals.set(id, { delay: Number(delay) || 0 });
    intervalsCreated++;
    return id;
  };
  window.clearInterval = function (id) {
    if (activeIntervals.delete(id)) intervalsCleared++;
    return origClearInterval.call(window, id);
  };
  window.clearTimeout = function (id) {
    if (activeIntervals.delete(id)) intervalsCleared++;
    return origClearTimeout.call(window, id);
  };

  // Track document, window, and document.body event listeners with DOM-spec deduplication,
  // { once: true } auto-removal, and AbortSignal cancellation.
  const origAdd = EventTarget.prototype.addEventListener;
  const origRemove = EventTarget.prototype.removeEventListener;
  const targetRegistries = new Map(); // 'window' | 'document' | 'body' -> Map<key, Map<listener, record>>

  function targetNameOf(target) {
    if (target === window) return 'window';
    if (target === document) return 'document';
    if (document.body && target === document.body) return 'body';
    return null;
  }

  function parseCapture(options) {
    if (typeof options === 'boolean') return options;
    return Boolean(options && options.capture);
  }

  function bucketFor(tName, key, create) {
    let byKey = targetRegistries.get(tName);
    if (!byKey) {
      if (!create) return null;
      byKey = new Map();
      targetRegistries.set(tName, byKey);
    }
    let byListener = byKey.get(key);
    if (!byListener) {
      if (!create) return null;
      byListener = new Map();
      byKey.set(key, byListener);
    }
    return byListener;
  }

  function untrack(tName, key, listener) {
    const byKey = targetRegistries.get(tName);
    if (!byKey) return null;
    const byListener = byKey.get(key);
    if (!byListener) return null;
    const rec = byListener.get(listener);
    if (!rec) return null;
    byListener.delete(listener);
    if (byListener.size === 0) byKey.delete(key);
    if (rec.abortCleanup) rec.abortCleanup();
    return rec;
  }

  EventTarget.prototype.addEventListener = function (type, listener, options) {
    const tName = targetNameOf(this);
    if (!tName || !listener || (typeof listener !== 'function' && typeof listener !== 'object')) {
      return origAdd.call(this, type, listener, options);
    }
    const optsObj = options && typeof options === 'object' ? options : null;
    if (optsObj && optsObj.signal && optsObj.signal.aborted) {
      return origAdd.call(this, type, listener, options);
    }

    const capture = parseCapture(options);
    const key = String(type) + '\0' + (capture ? '1' : '0');
    const byListener = bucketFor(tName, key, true);
    if (byListener.has(listener)) {
      // DOM spec deduplicates identical (target, type, listener, capture) registrations.
      return origAdd.call(this, type, listener, options);
    }

    const isOnce = Boolean(optsObj && optsObj.once);
    const actualListener = isOnce
      ? function onceWrapper(event) {
          untrack(tName, key, listener);
          if (typeof listener === 'function') return listener.call(this, event);
          if (typeof listener.handleEvent === 'function') return listener.handleEvent(event);
        }
      : listener;

    const rec = { actualListener, abortCleanup: null };
    if (optsObj && optsObj.signal && typeof optsObj.signal.addEventListener === 'function') {
      const sig = optsObj.signal;
      const onAbort = () => {
        untrack(tName, key, listener);
      };
      origAdd.call(sig, 'abort', onAbort, { once: true });
      rec.abortCleanup = () => origRemove.call(sig, 'abort', onAbort);
    }

    byListener.set(listener, rec);
    return origAdd.call(this, type, actualListener, options);
  };

  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    const tName = targetNameOf(this);
    if (!tName || !listener) {
      return origRemove.call(this, type, listener, options);
    }
    const capture = parseCapture(options);
    const key = String(type) + '\0' + (capture ? '1' : '0');
    const rec = untrack(tName, key, listener);
    return origRemove.call(this, type, rec ? rec.actualListener : listener, options);
  };

  function summarizeObserver(tracker) {
    let activeTargets = 0;
    let detachedTargets = 0;
    let connectedTargets = 0;
    const detachedDetails = [];
    for (const targets of tracker.byInstance.values()) {
      for (const el of targets) {
        activeTargets++;
        if (el && el.isConnected === false) {
          detachedTargets++;
          detachedDetails.push((el.tagName || 'NODE') + (el.id ? '#' + el.id : ''));
        } else {
          connectedTargets++;
        }
      }
    }
    return {
      activeObservers: tracker.byInstance.size,
      activeTargets,
      connectedTargets,
      detachedTargets,
      detachedDetails,
      observeCount: tracker.observeCount,
      unobserveCount: tracker.unobserveCount,
      disconnectCount: tracker.disconnectCount,
    };
  }

  function summarizeListeners() {
    const counts = { window: 0, document: 0, body: 0 };
    const byTargetType = {};
    for (const [tName, byKey] of targetRegistries.entries()) {
      for (const [key, byListener] of byKey.entries()) {
        const type = key.split('\0')[0];
        counts[tName] += byListener.size;
        const label = tName + ':' + type;
        byTargetType[label] = (byTargetType[label] || 0) + byListener.size;
      }
    }
    return {
      windowCount: counts.window,
      documentCount: counts.document,
      bodyCount: counts.body,
      totalGlobalCount: counts.window + counts.document + counts.body,
      byTargetType,
    };
  }

  window.__leakTracker = {
    snapshot() {
      return {
        resizeObserver: summarizeObserver(ro),
        mutationObserver: summarizeObserver(mo),
        intersectionObserver: summarizeObserver(io),
        intervals: {
          activeCount: activeIntervals.size,
          createdCount: intervalsCreated,
          clearedCount: intervalsCleared,
        },
        listeners: summarizeListeners(),
      };
    },
  };
}

test.beforeEach(async ({ page }, testInfo) => {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.addInitScript(installRegistrationTracker);
  await serveLeakApp(page, testInfo.project.metadata.htmxDir);
});

test('50 HTMX swaps keep observers, intervals, and document/window listeners constant', async ({
  page,
}, testInfo) => {
  await page.goto(`${ORIGIN}/page?gen=1`);
  const want =
    testInfo.project.name === 'firefox' ? '2.0.11' : testInfo.project.name.replace('htmx-', '');
  expect(await page.evaluate(() => window.htmx.version.replace(/^v/, ''))).toBe(want);

  await expect(page.locator('#leak-t1')).toHaveAttribute('data-table-expand-watched', 'true');
  await expect(page.locator('#static-t')).toHaveAttribute('data-table-expand-watched', 'true');
  await expect(page.locator('#work-gen-1')).toHaveAttribute('data-state', 'running');

  // One warm-up swap (including busy-dialog) so lazy one-time singletons (like <dialog>) settle.
  await runHtmxSwaps(page, 1, 2, { busyEvery: 1 });
  await expect(page.locator('#swap-root')).toHaveAttribute('data-gen', '2');
  await expect(page.locator('#work-gen-2')).toHaveAttribute('data-state', 'running');

  const baseline = await page.evaluate(() => window.__leakTracker.snapshot());
  expect(baseline.resizeObserver.detachedTargets).toBe(0);
  expect(baseline.mutationObserver.detachedTargets).toBe(0);
  expect(baseline.intersectionObserver.detachedTargets).toBe(0);

  // Run N = 50 real HTMX outerHTML swaps, exercising busy-dialog every 10th swap too.
  const N = 50;
  const finalGen = await runHtmxSwaps(page, N, 3, { busyEvery: 10 });
  expect(finalGen).toBe(52);
  await expect(page.locator('#swap-root')).toHaveAttribute('data-gen', '52');
  await expect(page.locator('#leak-t1')).toHaveAttribute('data-table-expand-watched', 'true');
  await expect(page.locator('#work-gen-52')).toHaveAttribute('data-state', 'running');

  const after = await page.evaluate(() => {
    const snap = window.__leakTracker.snapshot();
    return {
      snap,
      liveTables: document.querySelectorAll('table[data-table-expand]').length,
      liveSettingsRoots: document.querySelectorAll('[data-settings-root]').length,
    };
  });

  // 1. ResizeObserver: zero detached targets, constant target count matching live DOM, and
  // proved active churn (3 tables inside #swap-root x 50 swaps = 150 unobserve calls).
  expect(after.snap.resizeObserver.detachedTargets).toBe(0);
  expect(after.snap.resizeObserver.activeTargets).toBe(baseline.resizeObserver.activeTargets);
  expect(after.snap.resizeObserver.unobserveCount - baseline.resizeObserver.unobserveCount).toBeGreaterThanOrEqual(
    N * 3
  );
  // 4 live tables (static-t, leak-t1, nested-t, leak-t2); the Heuresis dialog no longer observes its size (#345).
  expect(after.liveTables).toBe(4);
  expect(after.snap.resizeObserver.activeTargets).toBe(after.liveTables);

  // 2. MutationObserver: zero detached targets, constant active count (1 settings root + 2 <html>
  // observers: header-pin and split focus-mode re-measure, both page-lifetime), and proved
  // disconnect on every swap.
  expect(after.snap.mutationObserver.detachedTargets).toBe(0);
  expect(after.snap.mutationObserver.activeTargets).toBe(baseline.mutationObserver.activeTargets);
  expect(after.snap.mutationObserver.activeTargets).toBe(after.liveSettingsRoots + 2);
  expect(after.snap.mutationObserver.disconnectCount - baseline.mutationObserver.disconnectCount).toBeGreaterThanOrEqual(
    N
  );

  // 3. IntersectionObserver: zero detached targets, constant active count.
  expect(after.snap.intersectionObserver.detachedTargets).toBe(0);
  expect(after.snap.intersectionObserver.activeTargets).toBe(
    baseline.intersectionObserver.activeTargets
  );

  // 4. setInterval: constant active count across 50 swaps, with >= 2*N intervals created & cleared
  // by working.js (glyphTimer + tickTimer) plus busy-dialog tick intervals.
  expect(after.snap.intervals.activeCount).toBe(baseline.intervals.activeCount);
  expect(after.snap.intervals.createdCount - baseline.intervals.createdCount).toBeGreaterThanOrEqual(
    N * 2
  );
  expect(after.snap.intervals.clearedCount - baseline.intervals.clearedCount).toBeGreaterThanOrEqual(
    N * 2
  );

  // 5. Global listeners on window, document, and document.body: zero per-swap accumulation.
  expect(after.snap.listeners.windowCount).toBe(baseline.listeners.windowCount);
  expect(after.snap.listeners.documentCount).toBe(baseline.listeners.documentCount);
  expect(after.snap.listeners.bodyCount).toBe(baseline.listeners.bodyCount);
  expect(after.snap.listeners.byTargetType).toEqual(baseline.listeners.byTargetType);

  // 6. Teardown check: swap #swap-root to an empty fragment and verify all swapped-widget
  // registrations drop cleanly while static chrome remains intact.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        document.body.addEventListener('htmx:afterSettle', () => resolve(), { once: true });
        window.htmx.ajax('GET', '/swap?empty=1', { target: '#swap-root', swap: 'outerHTML' });
      })
  );
  await expect(page.locator('#swap-empty')).toBeVisible();

  const afterEmpty = await page.evaluate(() => window.__leakTracker.snapshot());
  expect(afterEmpty.resizeObserver.detachedTargets).toBe(0);
  expect(afterEmpty.resizeObserver.activeTargets).toBe(baseline.resizeObserver.activeTargets - 3);
  expect(afterEmpty.mutationObserver.detachedTargets).toBe(0);
  expect(afterEmpty.mutationObserver.activeTargets).toBe(baseline.mutationObserver.activeTargets - 1);
  expect(afterEmpty.intervals.activeCount).toBe(0);
  // working.js's escScope keydown listener on document was removed on cleanup.
  expect(afterEmpty.listeners.documentCount).toBe(baseline.listeners.documentCount - 1);
  expect(afterEmpty.listeners.windowCount).toBe(baseline.listeners.windowCount);
});

test('command-palette IntersectionObserver disconnects cleanly across searches and HTMX swaps', async ({
  page,
}) => {
  await page.goto(`${ORIGIN}/page?gen=1`);
  await expect(page.locator('#leak-t1')).toHaveAttribute('data-table-expand-watched', 'true');

  // Open the Heuresis command palette via its header launcher and run repeated queries returning
  // paged entity rows (which creates [data-load-more] rows observed by IntersectionObserver),
  // interleaved with HTMX swaps.
  await page.click('#command-palette-input');
  const dialogInput = page.locator('#heuresis-input');
  await expect(dialogInput).toBeVisible();

  for (let i = 1; i <= 5; i++) {
    await dialogInput.fill(`alpha${i}`);
    await expect(page.locator('#command-palette-results [data-load-more]').first()).toBeVisible();
    await runHtmxSwaps(page, 2, 1 + i * 2);
  }

  const snap = await page.evaluate(() => window.__leakTracker.snapshot());
  expect(snap.intersectionObserver.observeCount).toBeGreaterThanOrEqual(5);
  expect(snap.intersectionObserver.disconnectCount).toBeGreaterThanOrEqual(4);
  expect(snap.intersectionObserver.activeObservers).toBeLessThanOrEqual(1);
  expect(snap.intersectionObserver.detachedTargets).toBe(0);
  expect(snap.resizeObserver.detachedTargets).toBe(0);
  expect(snap.mutationObserver.detachedTargets).toBe(0);
});

test('registration tracker detects intentional observer, interval, and listener leaks', async ({
  page,
}) => {
  await page.goto(`${ORIGIN}/page?gen=1`);
  const before = await page.evaluate(() => window.__leakTracker.snapshot());

  const after = await page.evaluate(() => {
    const detached = document.createElement('div');
    detached.id = 'leaked-node';
    document.body.appendChild(detached);

    new ResizeObserver(() => {}).observe(detached);
    new MutationObserver(() => {}).observe(detached, { childList: true });
    new IntersectionObserver(() => {}).observe(detached);
    setInterval(() => {}, 60000);
    document.addEventListener('click', () => {});
    window.addEventListener('resize', () => {});

    detached.remove();
    return window.__leakTracker.snapshot();
  });

  expect(after.resizeObserver.detachedTargets).toBe(before.resizeObserver.detachedTargets + 1);
  expect(after.mutationObserver.detachedTargets).toBe(before.mutationObserver.detachedTargets + 1);
  expect(after.intersectionObserver.detachedTargets).toBe(
    before.intersectionObserver.detachedTargets + 1
  );
  expect(after.intervals.activeCount).toBe(before.intervals.activeCount + 1);
  expect(after.listeners.documentCount).toBe(before.listeners.documentCount + 1);
  expect(after.listeners.windowCount).toBe(before.listeners.windowCount + 1);
});
