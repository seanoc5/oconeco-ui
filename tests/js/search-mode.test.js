// Run with: node --test tests/js/search-mode.test.js
// Pulls the BEGIN search ... END search block out of command-palette.js and runs it alone (same
// approach as palette-score.test.js), so Search mode's pure rules (issue #2150) are checked without
// a browser: when auto mode asks the router, how the grouped answer flattens into selectable rows,
// which scope the search-context pills hand over, and what counts as a mode override.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN search[^\n]*\n([\s\S]*?)\/\/ END search/);
assert.ok(m, 'BEGIN search / END search markers not found in command-palette.js');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.shouldAutoSearch = shouldAutoSearch; this.flattenSearchGroups = flattenSearchGroups; this.searchScope = searchScope; this.isModeOverride = isModeOverride; this.groupLabel = groupLabel;', ctx);

const groups = [
  { key: 'content', label: 'Content', count: 8, capped: true, items: [
    { title: 'Annexation petition', snippet: 'filed in 2019', url: '/content/7', channel: 'full-text' },
    { title: 'County boundaries', snippet: null, url: '/content/9', channel: 'solr' } ] },
  { key: 'other', label: 'Web & other', count: 1, items: [ { title: 'Overview', snippet: null, url: 'https://example.org/a', channel: 'full-text' } ] },
];

test('`#annexation` style input: grouped answer flattens to rows in group order, Discover row last', () => {
  const rows = Array.from(ctx.flattenSearchGroups(groups, '/discover?q=annexation&channels=1,4'));
  assert.deepEqual(rows.map((r) => r.kind), ['search', 'search', 'search', 'discover']);
  assert.deepEqual(rows.slice(0, 3).map((r) => r.item.group), ['content', 'content', 'other']);
  assert.equal(rows[0].item.route, '/content/7');
  assert.equal(rows[3].item.route, '/discover?q=annexation&channels=1,4');
  assert.match(rows[3].item.title, /Open in Discover/);
});
test('no results still offers Open in Discover; no target means no row', () => {
  assert.equal(ctx.flattenSearchGroups([], '/discover?q=x').length, 1);
  assert.equal(ctx.flattenSearchGroups([], null).length, 0);
});
test('group label shows "8+" only when a channel hit its limit, never "of N"', () => {
  assert.equal(ctx.groupLabel(groups[0]), 'Content (8+)');
  assert.equal(ctx.groupLabel(groups[1]), 'Web & other (1)');
  assert.equal(ctx.groupLabel({ label: 'Content', count: 7, capped: false, items: [] }), 'Content (7)', 'more than shown but exact');
});
test('auto mode asks the router only for a real query that no screen matched', () => {
  assert.equal(ctx.shouldAutoSearch('annexation', 0, false), true);
  assert.equal(ctx.shouldAutoSearch('a', 0, false), false, 'one character is too short');
  assert.equal(ctx.shouldAutoSearch('templates', 2, false), false, 'a screen matched: stay Command');
  assert.equal(ctx.shouldAutoSearch('f 12', 0, true), false, 'record-jump grammar stays Command');
  assert.equal(ctx.shouldAutoSearch('', 0, false), false);
});
test('scope reads the search-context pills from body data attributes and skips junk', () => {
  assert.deepEqual({ ...ctx.searchScope({ forumId: '12', contextId: '3' }) }, { forumId: 12, contextId: 3 });
  assert.deepEqual({ ...ctx.searchScope({ forumId: 'abc', templateId: '0' }) }, {});
  assert.deepEqual({ ...ctx.searchScope(null) }, {});
});
test('a mode override is a different mode than the auto verdict, for a non-empty query', () => {
  assert.equal(ctx.isModeOverride('search', 'command', 'annexation'), true);
  assert.equal(ctx.isModeOverride('command', 'search', 'templ'), true);
  assert.equal(ctx.isModeOverride('search', 'search', 'annexation'), false);
  assert.equal(ctx.isModeOverride(null, 'search', 'annexation'), false, 'no verdict yet: nothing to override');
  assert.equal(ctx.isModeOverride('search', 'command', '  '), false);
});
