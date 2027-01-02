// Headless Chrome against static fixture pages (file://). No app, no Spring context, no server.
// Uses the machine's installed Google Chrome (channel 'chrome'; preinstalled on GitHub's
// ubuntu-latest runners) so no browser download is needed.
const { defineConfig } = require('@playwright/test');

// The two htmx lines under test: 1.9.10 (the last 1.x; no app is confirmed on 1.x, so this guards
// the older line) and 2.0.11 (the newest 2.x any app vendors: corpusminder, SAMlytics, fand-app;
// spring-search-tempo is on 2.0.7).
const HTMX = [
  { name: 'htmx-1.9.10', dir: 'htmx-1' },
  { name: 'htmx-2.0.7', dir: 'htmx-2-0-7' },
  { name: 'htmx-2.0.11', dir: 'htmx-2' },
];

const DEFAULT_WORKERS = 4;

// Bounds default browser concurrency on high-core hosts (oconeco-ui#316); override locally via
// PW_WORKERS (positive integer or percentage, e.g. "8" or "50%") or Playwright's --workers flag.
function resolveWorkers(raw = process.env.PW_WORKERS) {
  if (raw === undefined) return DEFAULT_WORKERS;
  const trimmed = String(raw).trim();
  if (trimmed === '') return DEFAULT_WORKERS;
  if (/^\d+%$/.test(trimmed)) {
    const pct = Number(trimmed.slice(0, -1));
    if (Number.isSafeInteger(pct) && pct >= 1) return `${pct}%`;
  } else if (/^\d+$/.test(trimmed)) {
    const count = Number(trimmed);
    if (Number.isSafeInteger(count) && count >= 1) return count;
  }
  throw new RangeError(
    `Invalid PW_WORKERS=${JSON.stringify(raw)}: expected a positive integer or percentage (e.g. "4" or "50%")`
  );
}

module.exports = defineConfig({
  testDir: './specs',
  fullyParallel: true,
  workers: resolveWorkers(),
  reporter: [['list']],
  use: { headless: true },
  projects: [
    ...HTMX.map((h) => ({
      name: h.name,
      // Fixtures read this from the query string to pick which htmx build to load.
      metadata: { htmxDir: h.dir },
      use: { channel: 'chrome' },
    })),
    // Supported browsers are recent Firefox and Chrome (policy P1, oconeco-ui#194). The projects
    // above run in Chrome; this one reruns the layout-sensitive specs in Firefox.
    {
      name: 'firefox',
      metadata: { htmxDir: 'htmx-2' },
      testMatch: /(column-order|fit-viewport|frame|htmx-leak|htmx-resilience|keymap|panel|request-notice|split|table-cleanup|table-colhelp|table-expand-escape|table-glyph|table-one-line|table-pager|table-primary-width|tabs)\.spec\.js/,
      use: { browserName: 'firefox' },
    },
  ],
});
