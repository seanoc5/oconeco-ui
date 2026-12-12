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
vm.runInNewContext(m[1] + '\nthis.shouldAutoSearch = shouldAutoSearch; this.flattenSearchGroups = flattenSearchGroups; this.searchScope = searchScope; this.isModeOverride = isModeOverride; this.groupLabel = groupLabel; this.isQuestionShaped = isQuestionShaped; this.askContext = askContext; this.buildAskBody = buildAskBody; this.discoverAskUrl = discoverAskUrl; this.buildSearchBody = buildSearchBody; this.normalizeWebNotice = normalizeWebNotice; this.enterTarget = enterTarget; this.pickReport = pickReport;', ctx);

const groups = [
  { key: 'content', label: 'Content', count: 8, capped: true, items: [
    { title: 'Annexation petition', snippet: 'filed in 2019', url: '/content/7', channel: 'full-text' },
    { title: 'County boundaries', snippet: null, url: '/content/9', channel: 'solr' } ] },
  { key: 'other', label: 'Other', count: 1, items: [ { title: 'Overview', snippet: null, url: 'https://example.org/a', channel: 'full-text' } ] },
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
  assert.equal(ctx.groupLabel(groups[1]), 'Other (1)');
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

// --- Ask mode (issue #2302): auto mode's question rules. Same cases as OmnibarModeRulesTest.kt in corpusminder-spring. ---
test('a trailing question mark makes a question', () => {
  assert.equal(ctx.isQuestionShaped('annexation timeline?'), true);
  assert.equal(ctx.isQuestionShaped('  zoning?  '), true);
});
test('a question word first plus another word makes a question, in any case', () => {
  ['who funded this', 'What changed in 2019', 'WHY did it fail', 'how do I add a corpus', 'should we merge these',
    'can I export this', 'is this forum public', 'does it index pdfs', 'explain boilerplate detection',
    'summarize the annexation thread', 'summarise the thread', 'compare forum 4 and forum 9']
    .forEach((q) => assert.equal(ctx.isQuestionShaped(q), true, q));
});
test('plain topics, page names, a lone question word and blanks are not questions', () => {
  ['annexation', 'corpora', 'security clearance', 'what', 'compare', '?', '', '   ', 'island hopping', 'canal zoning', 'issue 12', 'whatever works']
    .forEach((q) => assert.equal(ctx.isQuestionShaped(q), false, "'" + q + "'"));
  assert.equal(ctx.isQuestionShaped(null), false);
});
test('ask context carries the page path and only the explicitly chosen scope ids', () => {
  const c = ctx.askContext({ forumId: '12', contextId: '', templateId: 'x' }, '/forums/12');
  assert.deepEqual(JSON.parse(JSON.stringify(c)), { forumId: 12, path: '/forums/12' });
  assert.equal(ctx.askContext({}, 'https://evil.example/').path, undefined, 'only a site-relative path');
  assert.equal(ctx.askContext({}, '//evil.example/').path, undefined);
  assert.equal(ctx.askContext({}, '/' + 'a'.repeat(500)).path.length, 200);
});
test('Open in Discover for an Ask ticks channel 3 and keeps the scope', () => {
  assert.equal(ctx.discoverAskUrl('why & how?', { forumId: 12 }), '/discover?q=why%20%26%20how%3F&channels=3&forumId=12');
  assert.equal(ctx.discoverAskUrl('x', null), '/discover?q=x&channels=3');
});
test('buildAskBody: single-forum Ask keeps pageContext.forumId and omits allForums/forumIds (issue #154)', () => {
  const pageCtx = { forumId: 12, contextId: 3, path: '/forums/12' };
  const body = JSON.parse(JSON.stringify(ctx.buildAskBody('what changed?', pageCtx, null)));
  assert.deepEqual(body, { task: 'what changed?', pageContext: { forumId: 12, contextId: 3, path: '/forums/12' } });
  assert.equal('allForums' in body, false);
  assert.equal('forumIds' in body, false);
  assert.equal('forumId' in body, false);
});
test('buildAskBody: all-forums Ask sets top-level allForums/forumIds and removes forumId without mutating inputs (issue #154)', () => {
  const pageCtx = { forumId: 12, contextId: 3, path: '/forums/12' };
  const allBody = JSON.parse(JSON.stringify(ctx.buildAskBody('what changed?', pageCtx, [])));
  assert.deepEqual(allBody, {
    task: 'what changed?',
    pageContext: { contextId: 3, path: '/forums/12' },
    allForums: true,
    forumIds: [],
  });
  assert.equal('forumId' in allBody, false);
  assert.equal('forumId' in allBody.pageContext, false);
  assert.equal(pageCtx.forumId, 12, 'caller pageContext is not mutated');

  const chosen = [10, 11];
  const subsetBody = JSON.parse(JSON.stringify(ctx.buildAskBody('what changed?', pageCtx, chosen)));
  assert.deepEqual(subsetBody, {
    task: 'what changed?',
    pageContext: { contextId: 3, path: '/forums/12' },
    allForums: true,
    forumIds: [10, 11],
  });
  chosen.push(99);
  assert.deepEqual(subsetBody.forumIds, [10, 11], 'forumIds array is copied');
});

test('Web rows carry their source site through flattening; own-content rows carry none (issue #2303)', () => {
  const web = [{ key: 'web', label: 'Web', count: 1, items: [{ title: 'Overview', snippet: null, url: 'https://example.org/a', channel: 'full-text', domain: 'example.org' }] }];
  const rows = Array.from(ctx.flattenSearchGroups(web, null));
  assert.equal(rows[0].item.domain, 'example.org');
  assert.equal(rows[0].item.group, 'web');
  assert.equal(Array.from(ctx.flattenSearchGroups(groups, null))[0].item.domain, null);
});
test('request body sends web:true only while the toggle is on, and keeps scope and text', () => {
  const on = ctx.buildSearchBody({ forumId: 3 }, 'brave news', true);
  assert.equal(on.web, true);
  assert.equal(on.q, 'brave news');
  assert.equal(on.forumId, 3);
  assert.equal('web' in ctx.buildSearchBody({ forumId: 3 }, 'x', false), false);
  assert.equal('semantic' in ctx.buildSearchBody({ forumId: 3 }, 'x', false), false, 'as-you-type calls omit semantic');
  assert.equal('semantic' in ctx.buildSearchBody({ forumId: 3 }, 'x', false, false), false);
  assert.equal(ctx.buildSearchBody({ forumId: 3 }, 'x', false, true).semantic, true);
  assert.equal('web' in ctx.buildSearchBody({}, 'x', false, true), false, 'semantic does not imply web');
});
test('web notice: message required, settings link kept only when site-relative', () => {
  assert.equal(ctx.normalizeWebNotice(null), null);
  assert.equal(ctx.normalizeWebNotice({ message: '' }), null);
  assert.equal(ctx.normalizeWebNotice({ message: 'No web results for this query.' }).settingsUrl, null);
  assert.equal(ctx.normalizeWebNotice({ message: 'm', settingsUrl: '/search/templates' }).settingsUrl, '/search/templates');
  assert.equal(ctx.normalizeWebNotice({ message: 'm', settingsUrl: 'https://evil.example/x' }).settingsUrl, null);
  assert.equal(ctx.normalizeWebNotice({ message: 'm', settingsUrl: '//evil.example/x' }).settingsUrl, null);
});

test('Enter in Search mode: untouched highlight runs the search (Discover row); a chosen row opens itself', () => {
  const rows = Array.from(ctx.flattenSearchGroups(groups, '/discover?q=x'));
  assert.equal(ctx.enterTarget(rows, 0, true, 'search', false).kind, 'discover', 'auto-highlighted first row: open Discover');
  assert.equal(ctx.enterTarget(rows, 1, false, 'search', false).item.route, '/content/9', 'user moved: open that row');
  assert.equal(ctx.enterTarget(rows, 0, false, 'search', false).item.route, '/content/7', 'user hovered row 0: open it');
  assert.equal(ctx.enterTarget(rows, 0, true, 'search', true).item.route, '/content/7', 'Ctrl/Cmd+Enter unchanged');
  assert.equal(ctx.enterTarget(rows, 0, true, 'command', false).item.route, '/content/7', 'other modes unchanged');
  assert.equal(ctx.enterTarget([], -1, true, 'search', false), null);
});

test('pickReport: a search row or the Discover row is filed under the answer\'s fragment id', () => {
  const row = { kind: 'search', item: { title: 'A', route: '/content/7' } };
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.pickReport(row, 42))),
    { path: '/fragments/42/pick', body: { kind: 'search-row', ref: '/content/7' } });
  const disc = { kind: 'discover', item: { title: 'Open in Discover', route: '/discover?q=x' } };
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.pickReport(disc, 42))),
    { path: '/fragments/42/pick', body: { kind: 'discover', ref: '/discover?q=x' } });
});

test('pickReport: nothing to report without a fragment id or for non-search rows', () => {
  const row = { kind: 'search', item: { route: '/content/7' } };
  assert.equal(ctx.pickReport(row, null), null);
  assert.equal(ctx.pickReport(row, undefined), null);
  assert.equal(ctx.pickReport({ kind: 'screen', item: { route: '/forums' } }, 42), null);
  assert.equal(ctx.pickReport({ kind: 'record', item: { route: '/forums/3' } }, 42), null);
  assert.equal(ctx.pickReport({ kind: 'ask', item: { query: 'q' } }, 42), null);
  assert.equal(ctx.pickReport(null, 42), null);
});
