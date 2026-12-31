// Run with: node --test tests/js/search-in.test.js
// oconeco-ui#172: the palette's "Search in" row speaks GET/PUT /api/v1/me/palette-types and hands web search off to Discover.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js'), 'utf8');
const m = src.match(/\/\/ BEGIN search-in[^\n]*\n([\s\S]*?)\/\/ END search-in/);
assert.ok(m, 'BEGIN search-in / END search-in markers not found');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.o = searchInOptions; this.b = searchInBody; this.f = searchInFlip; this.w = searchInWebOn; this.u = webHandoffUrl; this.E = SEARCH_IN_ENDPOINT; this.U = SEARCH_IN_URL; this.bulk = searchInBulk; this.pagesOn = searchInPagesOn; this.nothing = searchInNothing; this.kinds = searchedKindsText; this.why = lookupFailureReason; this.pf = partialFailures; this.ft = failuresText;', ctx);

const API = { types: [
  { key: 'Forum', label: 'Forum', defaultOn: true, on: true },
  { key: 'Comment', label: 'Comments', defaultOn: false, on: false },
  { key: 'Web', label: 'Web search (hand off to Discover)', defaultOn: false, on: false },
] };

test('endpoint is the per-person palette-types API', () => {
  assert.equal(ctx.E, '/api/v1/me/palette-types');
});
test('options keep the API labels and drop malformed entries', () => {
  const list = ctx.o({ types: [...API.types, null, { label: 'no key' }] });
  assert.equal(list.length, 3);
  assert.equal(list[1].label, 'Comments');
  assert.equal(ctx.o(null).length, 0);
});
test('the PUT body carries every kind, because a PUT replaces all earlier choices', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.b(ctx.o(API)))), { types: { Forum: true, Comment: false, Web: false } });
});
test('flip changes one kind and leaves the input list alone', () => {
  const before = ctx.o(API);
  const after = ctx.f(before, 'Comment');
  assert.equal(after[1].on, true);
  assert.equal(before[1].on, false);
  assert.equal(after[0].on, true);
  assert.equal(ctx.f(before, 'Nope').length, 3);
});
test('web is on only when the Web kind is on', () => {
  assert.equal(ctx.w(ctx.o(API)), false);
  assert.equal(ctx.w(ctx.f(ctx.o(API), 'Web')), true);
  assert.equal(ctx.w(null), false);
});
test('the web hand-off is a same-origin Discover link carrying the text', () => {
  assert.equal(ctx.u('a b&c'), '/discover?q=a%20b%26c');
});

const WITH_PAGES = { types: [...API.types, { key: 'Pages', label: 'Pages & commands', defaultOn: true, on: true }] };
const ons = (list) => list.map((o) => o.key + ':' + (o.on ? 1 : 0)).join(' ');

test('every call asks for the Pages kind, since a PUT without it would wipe a saved Pages choice', () => {
  assert.equal(ctx.U, '/api/v1/me/palette-types?pages=true');
});
test('Pages comes first when the API sends it', () => {
  assert.equal(ctx.o(WITH_PAGES)[0].key, 'Pages');
  assert.equal(ctx.o(API)[0].key, 'Forum');
});
test('pages are on unless the app lists a Pages kind and it is off', () => {
  assert.equal(ctx.pagesOn(null), true);
  assert.equal(ctx.pagesOn(ctx.o(API)), true);
  assert.equal(ctx.pagesOn(ctx.o(WITH_PAGES)), true);
  assert.equal(ctx.pagesOn(ctx.f(ctx.o(WITH_PAGES), 'Pages')), false);
});
test('All turns every kind on except Web, None turns everything off, Invert swaps all but Web', () => {
  const list = ctx.o(WITH_PAGES); // Pages:1 Forum:1 Comment:0 Web:0
  assert.equal(ons(ctx.bulk(list, 'all')), 'Pages:1 Forum:1 Comment:1 Web:0');
  assert.equal(ons(ctx.bulk(list, 'none')), 'Pages:0 Forum:0 Comment:0 Web:0');
  assert.equal(ons(ctx.bulk(list, 'invert')), 'Pages:0 Forum:0 Comment:1 Web:0');
  const withWeb = ctx.f(list, 'Web');
  assert.equal(ons(ctx.bulk(withWeb, 'all')), 'Pages:1 Forum:1 Comment:1 Web:1');
  assert.equal(ons(ctx.bulk(withWeb, 'invert')), 'Pages:0 Forum:0 Comment:1 Web:1');
  assert.equal(ons(ctx.bulk(withWeb, 'none')), 'Pages:0 Forum:0 Comment:0 Web:0');
});
test('nothing is selected only when a row exists and every kind is off', () => {
  assert.equal(ctx.nothing(null), false);
  assert.equal(ctx.nothing(ctx.bulk(ctx.o(WITH_PAGES), 'none')), true);
  assert.equal(ctx.nothing(ctx.f(ctx.bulk(ctx.o(WITH_PAGES), 'none'), 'Forum')), false);
});
test('the failure line names the kinds that were not searched', () => {
  assert.equal(ctx.kinds(ctx.o(WITH_PAGES)), 'forum');
  assert.equal(ctx.kinds(ctx.bulk(ctx.o(WITH_PAGES), 'all')), 'forum and comments');
  assert.equal(ctx.kinds(null), 'records');
});
test('failure reasons are plain words', () => {
  assert.equal(ctx.why(0), 'the search server didn’t answer in time.');
  assert.equal(ctx.why(504), 'the search server didn’t answer in time.');
  assert.equal(ctx.why(500), 'the search server had a problem.');
});

// The server's `failures` shape (EntityJumpPaletteService): [{type, reason: off|timeout|down, fallback?}], omitted when nothing failed.
const plain = (v) => JSON.parse(JSON.stringify(v));
const OPTS = [{ key: 'Forum', label: 'Forums', on: true }, { key: 'Comment', label: 'Comments', on: true }];
test('failures are read from the `failures` field, labelled from the Search in options, else the type in lower case', () => {
  assert.deepEqual(plain(ctx.pf({ status: 'partial', failures: [{ type: 'Forum', reason: 'timeout' }, { type: 'DOCUMENT', reason: 'down', fallback: true }] }, OPTS)),
    [{ label: 'forums', reason: 'timeout', fallback: false }, { label: 'document', reason: 'down', fallback: true }]);
  assert.deepEqual(plain(ctx.pf({ status: 'partial' }, OPTS)), []);
  assert.deepEqual(plain(ctx.pf({ status: 'partial', missing: ['Forums'] }, OPTS)), []); // the old guessed names are gone
});
test('a partial answer names the kinds that failed and why', () => {
  const f = (arr) => ctx.ft(ctx.pf({ failures: arr }, OPTS), true);
  assert.equal(f([{ type: 'Forum', reason: 'timeout' }]), 'Some results are missing: couldn’t search forums: the search server didn’t answer in time.');
  assert.equal(f([{ type: 'Forum', reason: 'down' }, { type: 'Comment', reason: 'down' }]), 'Some results are missing: couldn’t search forums and comments: the search server is down.');
  assert.equal(f([{ type: 'Forum', reason: 'off' }, { type: 'Comment', reason: 'timeout' }]),
    'Some results are missing: couldn’t search forums (search isn’t turned on for it); comments (the search server didn’t answer in time).');
});
test('kinds matched by name only are not reported as unsearched', () => {
  const f = (arr, partial) => ctx.ft(ctx.pf({ failures: arr }, OPTS), partial);
  assert.equal(f([{ type: 'Forum', reason: 'timeout', fallback: true }], true), 'Forums were matched by name only.');
  assert.equal(f([{ type: 'Forum', reason: 'timeout', fallback: true }, { type: 'Comment', reason: 'down', fallback: true }], true), 'Forums and comments were matched by name only.');
  assert.equal(f([{ type: 'Forum', reason: 'timeout', fallback: true }, { type: 'Comment', reason: 'down' }], true),
    'Some results are missing: couldn’t search comments: the search server is down. Forums were matched by name only.');
});
test('unavailable with failures names the kinds and the reason; with none it returns empty so the generic wording stays', () => {
  assert.equal(ctx.ft(ctx.pf({ status: 'unavailable', failures: [{ type: 'Forum', reason: 'off' }] }, OPTS), false), 'Couldn’t search forums: search isn’t turned on for it.');
  assert.equal(ctx.ft(ctx.pf({ status: 'unavailable' }, OPTS), false), '');
  assert.equal(ctx.ft([], true), '');
});
