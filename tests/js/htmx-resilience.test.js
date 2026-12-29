// Run with: node --test tests/js/htmx-resilience.test.js
// Unit tests for the pure helpers in static/oconeco/js/htmx-resilience.js (oconeco-ui#264).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/htmx-resilience.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN htmx-resilience-helpers[^\n]*\n([\s\S]*?)\/\/ END htmx-resilience-helpers/);
assert.ok(m, 'BEGIN htmx-resilience-helpers / END htmx-resilience-helpers markers not found');

const ctx = {};
vm.runInNewContext(
  m[1] +
    '\nthis.parseSlowMs = parseSlowMs;' +
    'this.isPollTrigger = isPollTrigger;' +
    'this.isRetryableGetMethod = isRetryableGetMethod;' +
    'this.sanitizeRequestId = sanitizeRequestId;' +
    'this.formatUtcTimestamp = formatUtcTimestamp;' +
    'this.buildErrorMessage = buildErrorMessage;' +
    'this.formatErrorCode = formatErrorCode;' +
    'this.computeToggleFlip = computeToggleFlip;' +
    'this.buildRollbackToastMessage = buildRollbackToastMessage;',
  ctx
);

test('parseSlowMs: accepts valid non-negative numbers and falls back otherwise', () => {
  assert.equal(ctx.parseSlowMs('400', 350), 400);
  assert.equal(ctx.parseSlowMs(0, 350), 0);
  assert.equal(ctx.parseSlowMs('350.6', 350), 351);
  assert.equal(ctx.parseSlowMs('-5', 350), 350);
  assert.equal(ctx.parseSlowMs('', 350), 350);
  assert.equal(ctx.parseSlowMs(null, 350), 350);
  assert.equal(ctx.parseSlowMs('bogus', 350), 350);
});

test('isPollTrigger: detects HTMX every-N polling triggers', () => {
  assert.equal(ctx.isPollTrigger('every 5s'), true);
  assert.equal(ctx.isPollTrigger('load, every 10s'), true);
  assert.equal(ctx.isPollTrigger('click'), false);
  assert.equal(ctx.isPollTrigger('everyday'), false);
  assert.equal(ctx.isPollTrigger(null), false);
});

test('isRetryableGetMethod: allows only GET for automatic retry replay', () => {
  assert.equal(ctx.isRetryableGetMethod('get'), true);
  assert.equal(ctx.isRetryableGetMethod('GET'), true);
  assert.equal(ctx.isRetryableGetMethod('post'), false);
  assert.equal(ctx.isRetryableGetMethod('DELETE'), false);
  assert.equal(ctx.isRetryableGetMethod('patch'), false);
  assert.equal(ctx.isRetryableGetMethod('put'), false);
  assert.equal(ctx.isRetryableGetMethod(''), false);
});

test('buildErrorMessage: returns plain-language sentences without leaking raw payloads', () => {
  assert.match(ctx.buildErrorMessage('network', 0), /reach the server/i);
  assert.match(ctx.buildErrorMessage('timeout', 0), /timed out/i);
  assert.match(ctx.buildErrorMessage('http', 401), /session/i);
  assert.match(ctx.buildErrorMessage('http', 403), /permission/i);
  assert.match(ctx.buildErrorMessage('http', 404), /not be found/i);
  assert.match(ctx.buildErrorMessage('http', 429), /too many/i);
  assert.match(ctx.buildErrorMessage('http', 500), /server ran into a problem/i);
  assert.match(ctx.buildErrorMessage('http', 504), /too long/i);
  assert.equal(ctx.buildErrorMessage('http', 500, '  Custom calm error.  '), 'Custom calm error.');
});

test('formatErrorCode: formats status/network/timeout code, optional sanitized request id, and UTC timestamp', () => {
  const ts = ctx.formatUtcTimestamp(Date.UTC(2026, 11, 29, 17, 41, 44, 512));
  assert.equal(ts, '2026-12-29T17:41:44Z');
  assert.equal(ctx.formatErrorCode('http', 500, ts, ''), 'HTTP 500 · 2026-12-29T17:41:44Z');
  assert.equal(ctx.formatErrorCode('http', 503, ts, 'req-abc_123'), 'HTTP 503 · req-abc_123 · 2026-12-29T17:41:44Z');
  assert.equal(ctx.formatErrorCode('network', 0, ts, ''), 'NET_ERR · 2026-12-29T17:41:44Z');
  assert.equal(ctx.formatErrorCode('timeout', 0, ts, ''), 'TIMEOUT · 2026-12-29T17:41:44Z');
  assert.equal(ctx.sanitizeRequestId('bad <script> id!'), 'badscriptid');
});

test('computeToggleFlip: flips custom labels/classes, default OconEco badge classes, and known label pairs', () => {
  const pill = ctx.computeToggleFlip(false, {
    currentText: 'Off',
    currentClasses: ['ui-badge', 'ui-badge-neutral'],
    dataState: 'off',
  });
  assert.equal(pill.nextState, true);
  assert.equal(pill.nextLabel, 'On');
  assert.deepEqual(Array.from(pill.addClasses), ['ui-badge-ok']);
  assert.deepEqual(Array.from(pill.removeClasses), ['ui-badge-neutral']);
  assert.equal(pill.nextDataState, 'on');

  const custom = ctx.computeToggleFlip(true, {
    onLabel: 'Pinned',
    offLabel: 'Unpinned',
    onClass: 'is-pinned active',
    offClass: 'is-unpinned',
    dataState: 'true',
  });
  assert.equal(custom.nextState, false);
  assert.equal(custom.nextLabel, 'Unpinned');
  assert.deepEqual(Array.from(custom.addClasses), ['is-unpinned']);
  assert.deepEqual(Array.from(custom.removeClasses), ['is-pinned', 'active']);
  assert.equal(custom.nextDataState, 'false');

  const staticText = ctx.computeToggleFlip(false, {
    currentText: 'Star',
    currentClasses: ['btn'],
  });
  assert.equal(staticText.nextState, true);
  assert.equal(staticText.nextLabel, null);
  assert.deepEqual(Array.from(staticText.addClasses), []);
});

test('buildRollbackToastMessage: uses custom message, label, or plain default', () => {
  assert.equal(ctx.buildRollbackToastMessage('Routing', 'Failed to toggle routing.'), 'Failed to toggle routing.');
  assert.equal(ctx.buildRollbackToastMessage('Routing', ''), 'Could not update Routing — reverted.');
  assert.equal(ctx.buildRollbackToastMessage('', ''), 'Could not save change — reverted to previous state.');
});
