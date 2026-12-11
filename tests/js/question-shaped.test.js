// Run with: node --test tests/js/question-shaped.test.js
// Pulls QUESTION_WORDS + isQuestionShaped out of command-palette.js and runs them on their own (oconeco-ui#249):
// which typed queries make auto mode open Ask. No npm install needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js'), 'utf8');
const m = src.match(/(var QUESTION_WORDS = [\s\S]*?\n    function isQuestionShaped[\s\S]*?\n    }\n)/);
assert.ok(m, 'QUESTION_WORDS / isQuestionShaped not found in command-palette.js');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.isQuestionShaped = isQuestionShaped;', ctx);
const q = (s) => ctx.isQuestionShaped(s);

test('the new question words open Ask when followed by at least one more word', () => {
    for (const w of ['where', 'when', 'which', 'whose', 'are', 'do', 'did', 'will', 'would', 'could', 'was', 'were', 'has', 'have', 'list']) {
        assert.equal(q(w + ' the corpus page'), true, w);
        assert.equal(q(w.toUpperCase() + ' x'), true, w + ' upper-case');
    }
    assert.equal(q('where is the corpus page'), true);
    assert.equal(q('when did this run'), true);
    assert.equal(q('tell me about the farm bill'), true);
});

test('a question word alone never flips the mode', () => {
    for (const w of ['where', 'when', 'which', 'whose', 'are', 'do', 'did', 'will', 'would', 'could', 'was', 'were', 'has', 'have', 'list', 'tell', 'tell me', 'is', 'who', 'how']) {
        assert.equal(q(w), false, w);
        assert.equal(q('  ' + w + '  '), false, w + ' padded');
    }
});

test('"tell" needs "me" (a page called "Tell ..." is not a question); the old rules still hold', () => {
    assert.equal(q('tell stories'), false);
    assert.equal(q('what is a corpus'), true);
    assert.equal(q('corpus?'), true);
    assert.equal(q('?'), false);
    assert.equal(q('settings page'), false);
});
