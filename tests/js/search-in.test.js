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
vm.runInNewContext(m[1] + '\nthis.o = searchInOptions; this.b = searchInBody; this.f = searchInFlip; this.w = searchInWebOn; this.u = webHandoffUrl; this.E = SEARCH_IN_ENDPOINT;', ctx);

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
