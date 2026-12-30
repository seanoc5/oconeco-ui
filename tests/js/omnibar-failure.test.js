// Run with: node --test tests/js/omnibar-failure.test.js
// Pulls the BEGIN failure ... END failure block out of command-palette.js and runs it alone (same
// approach as search-mode.test.js), so the rules for corpusminder#2973 are checked without a
// browser: a 401 becomes a sign-in notice, a beacon never carries a query string, and typing into a
// dead session is counted once per window, not once per keystroke.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN failure[^\n]*\n([\s\S]*?)\/\/ END failure/);
assert.ok(m, 'BEGIN failure / END failure markers not found in command-palette.js');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.failureNotice = failureNotice; this.payloadFailureNotice = payloadFailureNotice; this.failureBeaconBody = failureBeaconBody; this.shouldReportFailure = shouldReportFailure; this.isNetworkFetchError = isNetworkFetchError; this.askErrorText = askErrorText; this.QUIET = BEACON_QUIET_MS; this.ENDPOINT = CLIENT_ERROR_ENDPOINT;', ctx);

test('a 401 gives the sign-in notice linking to /login', () => {
  const n = ctx.failureNotice(401);
  assert.match(n.text, /signed out/);
  assert.equal(n.linkText, 'sign in again');
  assert.equal(n.href, '/login');
});
test('other statuses keep the caller\'s generic text (no notice)', () => {
  for (const s of [0, 403, 404, 500, 503]) assert.equal(ctx.failureNotice(s), null, String(s));
});
test('the beacon body is the path and status only; a query string (typed text) is dropped', () => {
  assert.deepEqual({ ...ctx.failureBeaconBody('/api/nav/palette/entities?q=secret+words&forumId=3', 401) },
    { source: 'omnibar', endpoint: '/api/nav/palette/entities', status: 401 });
});
test('a network error (no status) is reported as status 0, junk as 0 too', () => {
  assert.equal(ctx.failureBeaconBody('/api/nav/palette', 0).status, 0);
  assert.equal(ctx.failureBeaconBody('/api/nav/palette', undefined).status, 0);
  assert.equal(ctx.failureBeaconBody('/api/nav/palette', 99999).status, 0);
});
test('the beacon goes to the client-errors endpoint', () => assert.equal(ctx.ENDPOINT, '/api/v1/client-errors'));
test('the same endpoint+status inside the quiet window is reported once; later or different ones again', () => {
  const seen = {};
  assert.equal(ctx.shouldReportFailure(seen, '/api/v1/query/omnibar', 401, 1000), true);
  assert.equal(ctx.shouldReportFailure(seen, '/api/v1/query/omnibar', 401, 1000 + 500), false, 'next keystroke');
  assert.equal(ctx.shouldReportFailure(seen, '/api/nav/palette', 401, 1500), true, 'another endpoint');
  assert.equal(ctx.shouldReportFailure(seen, '/api/v1/query/omnibar', 500, 1500), true, 'another status');
  assert.equal(ctx.shouldReportFailure(seen, '/api/v1/query/omnibar', 401, 1000 + ctx.QUIET), true, 'window over');
});

test('browser fetch network errors become a plain reload hint instead of raw NetworkError text', () => {
  const ff = new TypeError('NetworkError when attempting to fetch resource.');
  const chrome = new TypeError('Failed to fetch');
  const safari = new Error('Load failed');
  for (const err of [ff, chrome, safari]) {
    assert.equal(ctx.isNetworkFetchError(err), true, err.message);
    assert.match(ctx.askErrorText(err), /reload the page/i);
  }
  const httpErr = Object.assign(new Error('Ask failed (500).'), { status: 500 });
  assert.equal(ctx.isNetworkFetchError(httpErr), false);
  assert.equal(ctx.askErrorText(httpErr), 'Ask failed (500).');
  assert.equal(ctx.askErrorText(null), 'Ask is unavailable right now.');
});

test('page-list failure notices: network, signed out and server error each say what happened (issue #416)', () => {
  const n = ctx.payloadFailureNotice(0), s = ctx.payloadFailureNotice(401), e = ctx.payloadFailureNotice(500);
  assert.match(n.text, /reach the server/);
  assert.equal(n.signIn, null);
  assert.match(s.text, /signed out/);
  assert.deepEqual({ ...s.signIn }, { text: 'Sign in', href: '/login' });
  assert.match(e.text, /problem/);
  for (const x of [n, s, e]) assert.equal(x.retryText, 'Try again');
});
