// Run with: node --test tests/js/palette-highlight.test.js
// Runs the BEGIN highlight ... END highlight block of command-palette.js alone (issue #231).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js'), 'utf8');
const m = src.match(/\/\/ BEGIN highlight[^\n]*\n([\s\S]*?)\/\/ END highlight/);
assert.ok(m, 'BEGIN highlight / END highlight markers not found');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.segs = highlightSegments;', ctx);
const marked = (t, q, max) => JSON.parse(JSON.stringify(ctx.segs(t, q, max).filter((s) => s.m).map((s) => s.t)));
const plain = (t, q, max) => ctx.segs(t, q, max).map((s) => s.t).join('');

test('marks a word prefix, case-insensitively, keeping original case', () => {
  assert.deepEqual(marked('Ballot 850A final', '850a'), ['850A']);
});
test('accent-insensitive', () => assert.deepEqual(marked('Café menu', 'cafe'), ['Café']));
test('every query word is marked', () => assert.deepEqual(marked('Full load of data', 'full dat'), ['Full', 'dat']));
test('prefers word starts over mid-word hits', () => assert.deepEqual(marked('xcat cat', 'cat'), ['cat']));
test('falls back to a substring hit', () => assert.deepEqual(marked('xcat', 'cat'), ['cat']));
test('no match: text unchanged, nothing marked', () => {
  assert.deepEqual(marked('Nothing here', 'zzz'), []);
  assert.equal(plain('Nothing here', 'zzz'), 'Nothing here');
});
test('empty query marks nothing', () => assert.deepEqual(marked('abc', ''), []));
test('a match past the cut shows a middle window with ellipses', () => {
  const title = 'Official canvass of the November 3 general election results for ballot measure 850A in the county as certified by the registrar of voters';
  const out = JSON.parse(JSON.stringify(ctx.segs(title, '850a', 40)));
  assert.deepEqual(out.filter((s) => s.m).map((s) => s.t), ['850A']);
  const text = out.map((s) => s.t).join('');
  assert.ok(text.startsWith('… ') && text.endsWith(' …'), text);
});
test('a match inside the head keeps the head', () => {
  assert.equal(plain('850A is early in a very long title that goes on and on and on', '850a', 20)[0], '8');
});
test('markup in text stays text', () => assert.deepEqual(marked('<b>x</b>', 'x'), ['x']));
