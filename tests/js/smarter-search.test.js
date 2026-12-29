// Run with: node --test tests/js/smarter-search.test.js
// Pulls the BEGIN chiplabel ... END chiplabel block out of command-palette.js and runs it alone
// (same approach as palette-score.test.js): the chip text and the mode-menu choice for each state.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN chiplabel[^\n]*\n([\s\S]*?)\/\/ END chiplabel/);
assert.ok(m, 'BEGIN chiplabel / END chiplabel markers not found in command-palette.js');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.chipLabel = chipLabel; this.menuChoice = menuChoice;', ctx);

const MODES = { command: { icon: '⌘', label: 'Command' }, search: { icon: '⌕', label: 'Search' }, ask: { icon: '✦', label: 'Ask' } };
const AUTO = { icon: '✳', label: 'Anything' };

test('auto mode at rest reads Anything, never Command', () => {
  assert.equal(ctx.chipLabel('command', false, MODES, AUTO), '✳ Anything');
});
test('auto mode shows its verdict once it has one', () => {
  assert.equal(ctx.chipLabel('search', false, MODES, AUTO), '✳ Anything: Search');
  assert.equal(ctx.chipLabel('ask', false, MODES, AUTO), '✳ Anything: Ask');
});
test('a frozen mode reads as that mode', () => {
  assert.equal(ctx.chipLabel('command', true, MODES, AUTO), '⌘ Command');
  assert.equal(ctx.chipLabel('ask', true, MODES, AUTO), '✦ Ask');
});
test('menu choice: auto when unfrozen, web for frozen Search with the web flag, ask-general or ask-all for Ask', () => {
  assert.equal(ctx.menuChoice('search', false, true), 'auto');
  assert.equal(ctx.menuChoice('search', true, true), 'web');
  assert.equal(ctx.menuChoice('search', true, false), 'search');
  assert.equal(ctx.menuChoice('ask', true, false), 'ask');
  assert.equal(ctx.menuChoice('ask', true, false, false), 'ask');
  assert.equal(ctx.menuChoice('ask', true, false, true), 'ask-all');
  assert.equal(ctx.menuChoice('ask', true, false, false, true), 'ask-general');
  assert.equal(ctx.menuChoice('ask', true, false, true, true), 'ask-general');
});
