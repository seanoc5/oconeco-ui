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

const cit = { singular: 'citation', plural: 'citations' };

test('known counts read "2 citations"', () => {
  assert.equal(note([{ ...cit, count: 2 }]), 'Advanced view: 2 citations');
});

test('one item uses the caller\'s singular word, never a guess', () => {
  assert.equal(note([{ ...cit, count: 1 }]), 'Advanced view: 1 citation');
  assert.equal(note([{ singular: 'status', plural: 'statuses', count: 1 }]), 'Advanced view: 1 status');
  assert.equal(note([{ singular: 'status', plural: 'statuses', count: 2 }]), 'Advanced view: 2 statuses');
  assert.equal(note([{ singular: 'person', plural: 'people', count: 2 }]), 'Advanced view: 2 people');
});

test('a null count is unknown: the panel still shows up as "1 more section"', () => {
  assert.equal(note([{ ...cit, count: null }]), 'Advanced view: 1 more section');
  assert.equal(note([{ ...cit, count: undefined }]), 'Advanced view: 1 more section');
  assert.equal(note([{ ...cit, count: NaN }]), 'Advanced view: 1 more section');
});

test('known and unknown panels combine, unknowns pooled', () => {
  assert.equal(note([{ ...cit, count: 2 }, { singular: 'note', plural: 'notes', count: null }]),
    'Advanced view: 2 citations · 1 more section');
  assert.equal(note([{ count: null }, { count: null }, { ...cit, count: 1 }]),
    'Advanced view: 1 citation · 2 more sections');
});

test('known empty panels say nothing; no panels at all means no note', () => {
  assert.equal(note([{ ...cit, count: 0 }]), '');
  assert.equal(note([]), '');
  assert.equal(note([{ ...cit, count: 0 }, { count: null }]), 'Advanced view: 1 more section');
});

test('a panel without words falls back to "item(s)"; the title is never used', () => {
  assert.equal(note([{ count: 1 }]), 'Advanced view: 1 item');
  assert.equal(note([{ title: 'Statuses', count: 4 }]), 'Advanced view: 4 items');
  assert.equal(note([{ singular: 'status', plural: null, count: 4 }]), 'Advanced view: 4 items');
});
