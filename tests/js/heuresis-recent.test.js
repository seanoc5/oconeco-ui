// Run with: node --test tests/js/heuresis-recent.test.js
// Unit tests for the pure Heuresis Recent tab helpers in static/oconeco/js/command-palette.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN recent[^\n]*\n([\s\S]*?)\/\/ END recent/);
assert.ok(m, 'BEGIN recent / END recent markers not found in command-palette.js');

const ctx = {};
vm.runInNewContext(
    m[1] +
    '\nthis.buildRecentTabUrl = buildRecentTabUrl;' +
    'this.normalizeRecentPayload = normalizeRecentPayload;' +
    'this.filterRecentItems = filterRecentItems;' +
    'this.formatRecentBadgeText = formatRecentBadgeText;',
    ctx
);
const plain = (v) => JSON.parse(JSON.stringify(v));

test('buildRecentTabUrl: builds query string cleanly for default, custom, and pre-parameterized URLs', () => {
    assert.equal(ctx.buildRecentTabUrl(null, 'recent', 50), '/api/nav/recent?mode=recent&limit=50');
    assert.equal(ctx.buildRecentTabUrl('/api/custom/recent', 'most_used', 25), '/api/custom/recent?mode=most_used&limit=25');
    assert.equal(ctx.buildRecentTabUrl('/api/nav/recent?scope=work', 'recent', 50), '/api/nav/recent?scope=work&mode=recent&limit=50');
    assert.equal(ctx.buildRecentTabUrl('/api/nav/recent', 'unknown', 0), '/api/nav/recent?mode=recent&limit=50');
});

test('normalizeRecentPayload: accepts both { mode, items } envelope and bare array', () => {
    const fromEnvelope = plain(ctx.normalizeRecentPayload({
        mode: 'recent',
        items: [
            { entityType: 'FORUM', entityId: 42, label: 'Architecture', url: '/forums/42', meta: 'Engineering', lastVisitedLabel: '5m ago', visitCount: 14 },
            { label: 'Missing URL' },
            { url: '/no-label' }
        ]
    }));
    assert.deepEqual(fromEnvelope, [
        { entityType: 'FORUM', entityId: 42, label: 'Architecture', url: '/forums/42', meta: 'Engineering', lastVisitedLabel: '5m ago', visitCount: 14 }
    ]);

    const fromArray = plain(ctx.normalizeRecentPayload([
        { entityType: 'TOPIC', entityId: 't-9', title: 'Caching strategy', route: '/topics/9', visitCount: 3 }
    ]));
    assert.deepEqual(fromArray, [
        { entityType: 'TOPIC', entityId: 't-9', label: 'Caching strategy', url: '/topics/9', meta: '', lastVisitedLabel: '', visitCount: 3 }
    ]);

    assert.deepEqual(plain(ctx.normalizeRecentPayload(null)), []);
    assert.deepEqual(plain(ctx.normalizeRecentPayload({})), []);
});

test('filterRecentItems: case-insensitive substring match across label, entityType, and meta', () => {
    const items = [
        { entityType: 'FORUM', label: 'Architecture', url: '/forums/1', meta: 'Platform design' },
        { entityType: 'QUESTION', label: 'How to configure Solr?', url: '/questions/2', meta: 'Search ops' },
        { entityType: 'DOCUMENT', label: 'Release Notes', url: '/docs/3', meta: 'v2.4 changelog' }
    ];
    assert.equal(ctx.filterRecentItems(items, '').length, 3);
    assert.equal(ctx.filterRecentItems(items, '   ').length, 3);
    assert.deepEqual(ctx.filterRecentItems(items, 'solr').map((i) => i.label), ['How to configure Solr?']);
    assert.deepEqual(ctx.filterRecentItems(items, 'forum').map((i) => i.label), ['Architecture']);
    assert.deepEqual(ctx.filterRecentItems(items, 'CHANGELOG').map((i) => i.label), ['Release Notes']);
    assert.deepEqual(ctx.filterRecentItems(items, 'nomatch'), []);
});

test('formatRecentBadgeText: prioritizes lastVisitedLabel in recent mode and visitCount in most_used mode', () => {
    const item = { lastVisitedLabel: '5m ago', visitCount: 14 };
    assert.equal(ctx.formatRecentBadgeText(item, 'recent'), '5m ago');
    assert.equal(ctx.formatRecentBadgeText(item, 'most_used'), '14 visits · 5m ago');
    assert.equal(ctx.formatRecentBadgeText({ lastVisitedLabel: '', visitCount: 1 }, 'most_used'), '1 visit');
    assert.equal(ctx.formatRecentBadgeText({ lastVisitedLabel: '', visitCount: 3 }, 'recent'), '3 visits');
    assert.equal(ctx.formatRecentBadgeText({ lastVisitedLabel: 'Yesterday', visitCount: null }, 'most_used'), 'Yesterday');
});
