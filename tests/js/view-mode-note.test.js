// Run with: node --test tests/js/view-mode-note.test.js
// Pulls the BEGIN note ... END note block out of view-mode.js and runs it alone (same approach as
// palette-score.test.js), so the Basic view's "Advanced view: ..." line (oconeco-ui#142) is checked
// without a browser: unknown counts are never dropped, and one item is not "1 citations".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/view-mode.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN note[^\n]*\n([\s\S]*?)\/\/ END note/);
assert.ok(m, 'BEGIN note / END note markers not found in view-mode.js');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.viewNoteText = viewNoteText;', ctx);
const note = (items) => ctx.viewNoteText(items);

test('known counts read "2 citations"', () => {
  assert.equal(note([{ title: 'Citations', count: 2 }]), 'Advanced view: 2 citations');
});

test('one item is singular, not "1 citations"', () => {
  assert.equal(note([{ title: 'Citations', count: 1 }]), 'Advanced view: 1 citation');
  assert.equal(note([{ title: 'Entries', count: 1 }]), 'Advanced view: 1 entry');
  assert.equal(note([{ title: 'Boxes', count: 1 }]), 'Advanced view: 1 box');
  assert.equal(note([{ title: 'Analysis', count: 1 }]), 'Advanced view: 1 analysis');
});

test('plural stays plural above one', () => {
  assert.equal(note([{ title: 'Entries', count: 3 }]), 'Advanced view: 3 entries');
});

test('a null count is unknown: the panel still shows up as "1 more section"', () => {
  assert.equal(note([{ title: 'Citations', count: null }]), 'Advanced view: 1 more section');
  assert.equal(note([{ title: 'Citations', count: undefined }]), 'Advanced view: 1 more section');
  assert.equal(note([{ title: 'Citations', count: NaN }]), 'Advanced view: 1 more section');
});

test('known and unknown panels combine, unknowns pooled', () => {
  assert.equal(note([{ title: 'Citations', count: 2 }, { title: 'Notes', count: null }]),
    'Advanced view: 2 citations · 1 more section');
  assert.equal(note([{ title: 'Notes', count: null }, { title: 'Log', count: null }, { title: 'Citations', count: 1 }]),
    'Advanced view: 1 citation · 2 more sections');
});

test('known empty panels say nothing; no panels at all means no note', () => {
  assert.equal(note([{ title: 'Citations', count: 0 }]), '');
  assert.equal(note([]), '');
  assert.equal(note([{ title: 'Citations', count: 0 }, { title: 'Notes', count: null }]), 'Advanced view: 1 more section');
});

test('a panel without a title falls back to "item(s)"', () => {
  assert.equal(note([{ title: '', count: 1 }]), 'Advanced view: 1 item');
  assert.equal(note([{ title: '', count: 4 }]), 'Advanced view: 4 items');
});
