// Mobile-safe baseline check (policy P1 "Mobile-safe baseline", oconeco-ui#74).
//
// Two specs:
//   selftest.spec.js          the checker against fixtures/ (file://), no app needed. Runs in this repo's CI.
//   mobile-baseline.spec.js   the checker against YOUR app's pages, listed in mobile.config.json.
//                             Skipped when that file is absent, so the selftest alone stays green here.
//
// Uses the machine's installed Google Chrome (channel 'chrome'; preinstalled on GitHub's
// ubuntu-latest runners), like tests/js. Screenshots land in test-results/ and are
// uploaded as a CI artifact by the app's workflow (see docs/mobile-baseline.md).
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.js/,
  fullyParallel: true,
  reporter: [['list']],
  outputDir: 'test-results',
  use: { channel: 'chrome', headless: true },
});
