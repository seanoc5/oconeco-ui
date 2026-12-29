// Shared HTMX leak-test fixture and route server used by both the fast registration-symmetry spec
// (tests/js/specs/htmx-leak.spec.js) and the scheduled Chromium CDP heap soak
// (tests/js/soak/htmx-heap-soak.js) for oconeco-ui#310.
const fs = require('fs');
const path = require('path');

const ORIGIN = 'http://app.test';
const LIB_DIR = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const NODE_MODULES = path.resolve(__dirname, '../node_modules');

// Representative set of oconeco-ui widgets loaded in typical app layouts, covering every module
// that registers observers, intervals, timers, or global document/window listeners.
const WIDGET_SCRIPTS = [
  'keymap.js',
  'toast.js',
  'undo-toast.js',
  'job-toast.js',
  'working.js',
  'busy-dialog.js',
  'click-feedback.js',
  'panel.js',
  'filters.js',
  'settings.js',
  'tabs.js',
  'split.js',
  'header-pin.js',
  'frame.js',
  'display-mode.js',
  'view-mode.js',
  'view-prefs-toolbar.js',
  'text-annotate.js',
  'hover-card.js',
  'highlight.js',
  'table-search.js',
  'table-expand.js',
  'table-tree.js',
  'bulk-select-kit.js',
  'column-chooser.js',
  'type-chip.js',
  'markdown-lite.js',
  'command-palette.js',
  'htmx-resilience.js',
];

function buildTableRows(gen, rowCount) {
  const rows = [];
  for (let i = 1; i <= rowCount; i++) {
    rows.push(
      `<tr id="leak-t1-row-${i}" tabindex="0" data-expanded="false">
        <td>
          <button type="button" data-table-expand-toggle aria-expanded="false">&gt;</button>
          <a id="hc-trigger-${i}" href="#r${i}" data-hover-card-trigger="hover-card-${i}">Item ${gen}.${i}</a>
          <div id="hover-card-${i}" class="hidden" popover="auto">Hover card ${gen}.${i}</div>
        </td>
        <td class="cell">Row ${i} (gen ${gen})</td>
      </tr>
      <tr id="leak-t1-detail-row-${i}" class="hidden"><td colspan="2">
        Detail ${gen}.${i}
        ${i === 1 ? `<table id="nested-t" data-table-expand="inline" data-gen="${gen}">
          <tbody>
            <tr id="nested-t-row-1" tabindex="0"><td><div data-hover-card-clip>Nested table row ${gen}</div></td></tr>
          </tbody>
        </table>` : ''}
      </td></tr>`
    );
  }
  return rows.join('\n');
}

function buildSwapFragment(gen, { rowsPerTable = 2, mountWorking = true } = {}) {
  return `<div id="swap-root" data-gen="${gen}">
  <section id="panel-main" data-panel data-fit-viewport>
    <div data-panel-band>
      <button type="button" data-panel-toggle aria-expanded="true" aria-controls="panel-main-body">Panel gen ${gen}</button>
      <button type="button" data-command-palette-trigger>Search</button>
    </div>
    <div id="panel-main-body" data-panel-body>
      ${mountWorking ? `<div id="work-gen-${gen}" data-working-auto data-working data-state="idle" hidden></div>` : ''}
      <div id="tabs-${gen}" data-oconeco-tabs role="tablist">
        <button type="button" role="tab" data-tab-key="all" aria-selected="true" aria-controls="tab-pane-all">All</button>
        <button type="button" role="tab" data-tab-key="open" aria-selected="false" aria-controls="tab-pane-open">Open</button>
      </div>
      <div id="tab-pane-all" role="tabpanel" data-tab-panel="all">
        <table id="leak-t1" data-table-expand="kit" data-gen="${gen}">
          <tbody>
            ${buildTableRows(gen, rowsPerTable)}
          </tbody>
        </table>
        <table id="leak-t2" data-table-expand="inline" data-gen="${gen}">
          <tbody>
            <tr id="leak-t2-row-1" tabindex="0">
              <td><button type="button" data-table-expand-toggle data-expand-cue aria-expanded="false">&gt;</button></td>
              <td><div id="clip-${gen}" class="clip" style="max-width:80px;overflow:hidden;white-space:nowrap" data-hover-card-trigger="leak-t2-clip-card" data-hover-card-clip>Very long truncated inline cell text for generation ${gen} that exceeds eighty pixels</div></td>
            </tr>
          </tbody>
        </table>
        <div id="leak-t2-clip-card" class="hidden" data-hover-card-clip-card popover="auto"></div>
      </div>
      <div id="tab-pane-open" role="tabpanel" data-tab-panel="open" hidden>Open tab ${gen}</div>

      <form id="filters-form" data-filters-form data-filters-panel="panel-main">
        <input id="filters-q" name="q" type="search" value="">
      </form>

      <div data-table-search data-table-search-url="/suggest">
        <input id="leak-search" data-table-search-input type="search" role="combobox" aria-expanded="false">
        <div data-table-search-list role="listbox" hidden></div>
        <div data-table-search-status></div>
      </div>

      <div id="settings-root" data-settings-root data-gen="${gen}">
        <input data-settings-filter type="search" value="">
        <span data-settings-override-count>1</span>
        <div data-setting-row data-setting-overridden="true">Setting A gen ${gen}</div>
        <div data-setting-row>Setting B gen ${gen}</div>
      </div>

      <div id="text-annotate-pop" popover="manual">
        <span data-ta-quote></span><span data-ta-source></span><span data-ta-status></span>
        <button type="button" data-ta-action="BOOST">Boost</button>
        <form data-ta-note-form hidden><textarea></textarea></form>
      </div>
      <div id="ta-doc" data-annotatable data-annotate-url="/annotate" data-annotate-notice="1" data-annotate-doc="d${gen}">
        Annotatable sample text for generation ${gen}.
      </div>

      <button id="busy-swap-btn" type="button"
              hx-get="/swap?gen=${gen + 1}"
              hx-target="#swap-root"
              hx-swap="outerHTML"
              data-busy-dialog="Refreshing fragment…">Refresh with busy dialog</button>
    </div>
  </section>
</div>`;
}

function buildPageHtml(gen, opts = {}) {
  const scriptTags = WIDGET_SCRIPTS.map(
    (name) => `<script src="/oconeco/js/${name}" defer></script>`
  ).join('\n');

  return `<!doctype html>
<html data-header="scroll" data-theme="charcoal">
<head>
<meta charset="utf-8">
<title>HTMX leak regression fixture</title>
<style>.hidden{display:none}[hidden]{display:none!important}</style>
<script src="/htmx.js"></script>
<script src="/tinykeys.js"></script>
${scriptTags}
</head>
<body>
<header data-site-header data-pinned-header>
  <div id="command-palette-anchor" style="position:relative">
    <span id="command-palette-mode-chip"></span>
    <span id="command-palette-mode-live"></span>
    <input id="command-palette-input" type="text" placeholder="Search or jump"
           data-omnibar-features="search ask jump heuresis">
    <div id="command-palette-overlay" class="hidden">
      <ul id="command-palette-results"></ul>
      <p id="command-palette-empty" class="hidden">No matches</p>
      <p id="command-palette-status"></p>
    </div>
  </div>
</header>

<main>
  ${buildSwapFragment(gen, opts)}
  <table id="static-t" data-table-expand="kit">
    <tbody><tr id="static-t-row-1" tabindex="0"><td>Static reference row</td></tr></tbody>
  </table>
</main>

<script>
// Mounts & starts any [data-working-auto] indicator inside newly swapped fragments once per load,
// mirroring how Ask / agent fragments activate OconecoWorking with an escScope on document.
document.addEventListener('DOMContentLoaded', function () {
  function mountWorkingIn(scope) {
    if (!window.OconecoWorking || !scope) return;
    var nodes = [];
    if (scope.matches && scope.matches('[data-working-auto]')) nodes.push(scope);
    if (scope.querySelectorAll) {
      scope.querySelectorAll('[data-working-auto]').forEach(function (n) { nodes.push(n); });
    }
    nodes.forEach(function (node) {
      if (node.dataset.workingMounted) return;
      node.dataset.workingMounted = '1';
      var w = window.OconecoWorking.mount(node, {
        onStop: function () {},
        escScope: document
      });
      w.start('Working ' + (node.id || ''));
    });
  }
  mountWorkingIn(document);
  if (window.htmx && typeof window.htmx.onLoad === 'function') {
    window.htmx.onLoad(mountWorkingIn);
  }
});
</script>
</body>
</html>`;
}

async function serveLeakApp(page, htmxDir, opts = {}) {
  const htmxJs = fs.readFileSync(path.join(NODE_MODULES, htmxDir, 'dist/htmx.js'));
  const tinykeysJs = fs.readFileSync(path.join(NODE_MODULES, 'tinykeys/dist/tinykeys.umd.js'));
  const scriptCache = new Map();
  for (const name of WIDGET_SCRIPTS) {
    scriptCache.set(name, fs.readFileSync(path.join(LIB_DIR, name)));
  }

  await page.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    const ok = (body, type = 'text/html') =>
      route.fulfill({
        status: 200,
        contentType: type,
        body,
        headers: { 'cache-control': 'no-store' },
      });

    if (u.pathname === '/htmx.js') return ok(htmxJs, 'text/javascript');
    if (u.pathname === '/tinykeys.js') return ok(tinykeysJs, 'text/javascript');
    if (u.pathname.startsWith('/oconeco/js/')) {
      const name = path.basename(u.pathname);
      if (scriptCache.has(name)) return ok(scriptCache.get(name), 'text/javascript');
    }
    if (u.pathname === '/suggest') {
      return ok('<div role="option" data-href="/hit-1"><span data-suggest-title>Hit one</span></div>');
    }
    if (u.pathname === '/api/nav/palette') {
      return ok(
        JSON.stringify({
          entries: [
            { id: 'home', name: 'Home', route: '/home', summary: 'Home', sectionName: 'Places' },
            { id: 'desk', name: 'Swarm Desk', route: '/desk', summary: 'Desk', sectionName: 'Places' },
          ],
          entityJump: true,
        }),
        'application/json'
      );
    }
    if (u.pathname === '/api/nav/palette/entities') {
      const q = u.searchParams.get('q') || 'alpha';
      const offset = Number(u.searchParams.get('offset') || 0);
      const results = [];
      for (let i = 0; i < 30; i++) {
        results.push({
          type: 'FORUM',
          id: 100 + offset + i,
          title: `${q} forum ${offset + i}`,
          route: `/forums/${100 + offset + i}`,
          group: 'PLACE',
        });
      }
      return ok(
        JSON.stringify({
          status: 'ok',
          results,
          hasMore: { PLACE: true, CONTENT: false },
          hasMoreAny: true,
          offset,
        }),
        'application/json'
      );
    }
    if (u.pathname === '/swap') {
      const gen = parseInt(u.searchParams.get('gen') || '2', 10);
      if (u.searchParams.get('empty') === '1') {
        return ok('<div id="swap-root" data-gen="empty"><p id="swap-empty">Cleared</p></div>');
      }
      return ok(buildSwapFragment(gen, opts));
    }
    if (u.pathname === '/page') {
      const gen = parseInt(u.searchParams.get('gen') || '1', 10);
      return ok(buildPageHtml(gen, opts));
    }
    return route.fulfill({ status: 404, body: 'not found' });
  });
}

// Runs `count` real HTMX outerHTML swaps in-page, awaiting htmx:afterSettle on each swap so every
// lifecycle hook (beforeCleanupElement, afterSwap, onLoad, afterSettle, afterRequest) executes.
async function runHtmxSwaps(page, count, startGen, { busyEvery = 0 } = {}) {
  return page.evaluate(
    async ({ n, firstGen, busyStep }) => {
      function doOneSwap(gen, useBusyButton) {
        return new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            document.body.removeEventListener('htmx:afterSettle', onSettle);
            reject(new Error('Timed out waiting for htmx:afterSettle on gen ' + gen));
          }, 5000);
          function onSettle() {
            const root = document.getElementById('swap-root');
            if (root && root.getAttribute('data-gen') === String(gen)) {
              clearTimeout(timer);
              document.body.removeEventListener('htmx:afterSettle', onSettle);
              resolve();
            }
          }
          document.body.addEventListener('htmx:afterSettle', onSettle);
          if (useBusyButton) {
            const btn = document.getElementById('busy-swap-btn');
            if (btn) {
              btn.click();
              return;
            }
          }
          window.htmx.ajax('GET', '/swap?gen=' + gen, {
            target: '#swap-root',
            swap: 'outerHTML',
          });
        });
      }

      let gen = firstGen;
      for (let i = 0; i < n; i++) {
        const useBusy = busyStep > 0 && (i + 1) % busyStep === 0;
        await doOneSwap(gen, useBusy);
        gen++;
      }
      return gen - 1;
    },
    { n: count, firstGen: startGen, busyStep: busyEvery }
  );
}

module.exports = {
  ORIGIN,
  WIDGET_SCRIPTS,
  buildSwapFragment,
  buildPageHtml,
  serveLeakApp,
  runHtmxSwaps,
};
