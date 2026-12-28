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

const DEFAULT_WORKERS = 4;

// Bounds default browser concurrency on high-core hosts (oconeco-ui#316, #326). Kept self-contained
// rather than shared with tests/js because apps copy tests/mobile/ standalone (docs/mobile-baseline.md).
// Override locally via PW_WORKERS (positive integer or percentage, e.g. "8" or "50%") or --workers.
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
  testDir: '.',
  testMatch: /.*\.spec\.js/,
  fullyParallel: true,
  workers: resolveWorkers(),
  reporter: [['list']],
  outputDir: 'test-results',
  use: { channel: 'chrome', headless: true },
});
