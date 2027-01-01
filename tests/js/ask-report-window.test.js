// Run with: node --test tests/js/ask-report-window.test.js
// Pulls the BEGIN report-window ... END report-window block out of ask-page.js and runs it alone: the Ask page
// sends at most one connection-failure report per endpoint every 30 seconds, like command-palette.js (issue #491).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/ask-page.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN report-window[^\n]*\n([\s\S]*?)\/\/ END report-window/);
assert.ok(m, 'BEGIN report-window / END report-window markers not found in ask-page.js');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.shouldReport = shouldReport; this.QUIET = REPORT_QUIET_MS;', ctx);

test('the window is 30 seconds, same as the search window', () => assert.equal(ctx.QUIET, 30000));
test('the first failure is reported, a repeat inside the window is not', () => {
  const seen = {};
  assert.equal(ctx.shouldReport(seen, '/api/agent/sessions/1/messages', 1000), true);
  assert.equal(ctx.shouldReport(seen, '/api/agent/sessions/1/messages', 1000 + 29999), false);
});
test('after the window passes the endpoint is reported again', () => {
  const seen = {};
  ctx.shouldReport(seen, '/a', 0);
  assert.equal(ctx.shouldReport(seen, '/a', 30000), true);
});
test('a different endpoint has its own window; query strings do not make a new key', () => {
  const seen = {};
  ctx.shouldReport(seen, '/a?x=1', 0);
  assert.equal(ctx.shouldReport(seen, '/b', 10), true);
  assert.equal(ctx.shouldReport(seen, '/a?x=2', 10), false);
});
