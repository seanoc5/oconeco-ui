// Run with: node --test tests/js/toast.test.js
// Unit tests for the pure helpers in static/oconeco/js/toast.js:
// 24h TTL retention resolution, entry normalization, pruning, unread counting, relative formatting.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/toast.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN toast-helpers[^\n]*\n([\s\S]*?)\/\/ END toast-helpers/);
assert.ok(m, 'BEGIN toast-helpers / END toast-helpers markers not found in toast.js');

const ctx = {};
vm.runInNewContext(
    m[1] +
    '\nthis.resolveRetentionMs = resolveRetentionMs;' +
    'this.normalizeEntry = normalizeEntry;' +
    'this.pruneEntries = pruneEntries;' +
    'this.countUnreadEntries = countUnreadEntries;' +
    'this.formatRelative = formatRelative;',
    ctx
);

const DAY_MS = 24 * 60 * 60 * 1000;

test('resolveRetentionMs: prefers custom override, then data attribute hours, then 24h default', () => {
    assert.equal(ctx.resolveRetentionMs(null, null, DAY_MS), DAY_MS);
    assert.equal(ctx.resolveRetentionMs(null, '12', DAY_MS), 12 * 60 * 60 * 1000);
    assert.equal(ctx.resolveRetentionMs(5000, '12', DAY_MS), 5000);
    assert.equal(ctx.resolveRetentionMs(0, '0', DAY_MS), DAY_MS);
    assert.equal(ctx.resolveRetentionMs(-10, 'bogus', DAY_MS), DAY_MS);
    assert.equal(ctx.resolveRetentionMs(NaN, '', DAY_MS), DAY_MS);
});

test('normalizeEntry: preserves epoch ts, parses legacy ISO time, falls back to fallbackNow', () => {
    const now = 1_700_000_000_000;
    const withTs = ctx.normalizeEntry({ id: 'a', message: 'Saved', type: 'success', ts: 1_699_999_000_000 }, now);
    assert.equal(withTs.id, 'a');
    assert.equal(withTs.message, 'Saved');
    assert.equal(withTs.type, 'success');
    assert.equal(withTs.ts, 1_699_999_000_000);
    assert.equal(withTs.time.getTime(), 1_699_999_000_000);

    const legacyIso = '2026-12-15T01:00:00.000Z';
    const fromTime = ctx.normalizeEntry({ id: 'b', message: 'Old format', time: legacyIso }, now);
    assert.equal(fromTime.ts, Date.parse(legacyIso));
    assert.equal(fromTime.type, 'info');

    const fallback = ctx.normalizeEntry({ message: 'No timestamp' }, now);
    assert.equal(fallback.ts, now);

    assert.equal(ctx.normalizeEntry(null, now), null);
});

test('pruneEntries: drops items older than retentionMs and caps at maxHistory', () => {
    const now = 1_700_100_000_000;
    const entries = [
        { id: '1', ts: now - 1000 },
        { id: '2', ts: now - DAY_MS + 1 },
        { id: '3', ts: now - DAY_MS },
        { id: '4', ts: now - DAY_MS - 1 },
        { id: '5', ts: now - 2 * DAY_MS }
    ];
    const kept = Array.from(ctx.pruneEntries(entries, now, DAY_MS, 50));
    assert.deepEqual(kept.map((e) => e.id), ['1', '2', '3']);

    const capped = Array.from(ctx.pruneEntries(entries, now, DAY_MS, 2));
    assert.deepEqual(capped.map((e) => e.id), ['1', '2']);
});

test('countUnreadEntries: counts items strictly newer than lastSeenAt', () => {
    const entries = [
        { id: '1', ts: 3000 },
        { id: '2', ts: 2000 },
        { id: '3', ts: 1000 }
    ];
    assert.equal(ctx.countUnreadEntries(entries, 0), 3);
    assert.equal(ctx.countUnreadEntries(entries, 1000), 2);
    assert.equal(ctx.countUnreadEntries(entries, 2000), 1);
    assert.equal(ctx.countUnreadEntries(entries, 3000), 0);
    assert.equal(ctx.countUnreadEntries(entries, 9999), 0);
});

test('formatRelative: produces Just now, minutes, hours, days', () => {
    const now = 1_700_100_000_000;
    assert.equal(ctx.formatRelative(now, now), 'Just now');
    assert.equal(ctx.formatRelative(now - 59_000, now), 'Just now');
    assert.equal(ctx.formatRelative(now - 60_000, now), '1m ago');
    assert.equal(ctx.formatRelative(now - 15 * 60_000, now), '15m ago');
    assert.equal(ctx.formatRelative(now - 3 * 3600_000, now), '3h ago');
    assert.equal(ctx.formatRelative(now - 2 * DAY_MS, now), '2d ago');
});
