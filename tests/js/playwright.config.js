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

module.exports = defineConfig({
  testDir: './specs',
  fullyParallel: true,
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
      testMatch: /(fit-viewport|panel|table-cleanup|table-one-line|table-pager)\.spec\.js/,
      use: { browserName: 'firefox' },
    },
  ],
});
