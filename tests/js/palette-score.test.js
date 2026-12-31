// Run with: node --test tests/js/palette-score.test.js
// Pulls the BEGIN score ... END score block out of command-palette.js and runs it alone, the way
// fand-app's PaletteScoreTest does, so the matcher contract (policy section 8, rule 5) is checked
// without a browser. No npm install needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN score[^\n]*\n([\s\S]*?)\/\/ END score/);
assert.ok(m, 'BEGIN score / END score markers not found in command-palette.js');
const ctx = {};
const v = src.match(/\/\/ BEGIN via[^\n]*\n([\s\S]*?)\/\/ END via/);
assert.ok(v, 'BEGIN via / END via markers not found in command-palette.js');
vm.runInNewContext(m[1] + v[1] + '\nthis.matchScore = matchScore; this.withVia = withVia;', ctx);
const score = (entry, q) => ctx.matchScore(entry, q);

const refresh = { label: 'Materialize Refresh', description: 'Rebuild the materialized views', keywords: 'refresh reload sync rebuild', path: '/admin/refresh' };
const fullLoad = { label: 'Full Load', description: 'Reload everything from source', keywords: 'import load all', path: '/admin/full-load' };
// corpusminder's field names for the same things
const cm = { name: 'Batch Jobs', route: '/admin/batch', summary: 'Spring Batch job monitor.', keywords: 'batch jobs monitor spring parity check solr' };

test('a prefix finds the entry', () => assert.ok(score(refresh, 'refr') > 0));
test('two word prefixes find it ("mat ref")', () => assert.ok(score(refresh, 'mat ref') > 0));
test('words may come in any order', () => assert.ok(score(refresh, 'ref mat') > 0));
test('every word must match: one miss is no match', () => assert.equal(score(refresh, 'mat zzz'), 0));
test('a synonym that exists only in keywords finds it', () => assert.ok(score(refresh, 'reload') > 0));
test('a word only in the description finds it', () => assert.ok(score(refresh, 'views') > 0));
test('a word only in the path finds it', () => assert.ok(score(fullLoad, 'full-load') > 0));
test('corpusminder field names (name/route/summary) work', () => {
  assert.ok(score(cm, 'bat') > 0);
  assert.ok(score(cm, 'monitor') > 0);
  assert.ok(score(cm, 'parity') > 0);
  assert.ok(score(cm, '/admin/batch') > 0);
});
test('rank: exact > prefix > word-prefix > substring > keyword > description > path', () => {
  const rank = [
    { label: 'load' },
    { label: 'loading dock' },
    { label: 'full loading' },
    { label: 'upload' },
    { label: 'zzz', keywords: 'loading' },
    { label: 'zzz', description: 'loading' },
    { label: 'zzz', path: '/loading' },
  ].map((e) => score(e, 'load'));
  for (let i = 1; i < rank.length; i++) assert.ok(rank[i - 1] > rank[i], 'rank ' + (i - 1) + ' > rank ' + i + ': ' + rank);
});
test('a label hit outranks a keyword hit outranks a description hit', () => {
  assert.ok(score({ label: 'Reindex' }, 'reindex') > score({ label: 'Jobs', keywords: 'reindex' }, 'reindex'));
  assert.ok(score({ label: 'Jobs', keywords: 'reindex' }, 'reindex') > score({ label: 'Jobs', description: 'reindex' }, 'reindex'));
});
test('typing the label words in order beats scattered hits', () => {
  assert.ok(score(fullLoad, 'full load') > score({ label: 'Load Full Backups' }, 'full load'));
});
test('an empty query scores 0 (the caller shows Resume/recent instead)', () => {
  assert.equal(score(refresh, ''), 0);
  assert.equal(score(refresh, '   '), 0);
});

test('withVia puts the query before a #fragment, never inside it', () => {
  assert.equal(ctx.withVia('/admin/batch#run-parity-check', 'PALETTE'), '/admin/batch?via=PALETTE#run-parity-check');
  assert.equal(ctx.withVia('/forums?x=1#a', 'PALETTE'), '/forums?x=1&via=PALETTE#a');
  assert.equal(ctx.withVia('/forums', 'PALETTE_ENTITY'), '/forums?via=PALETTE_ENTITY');
  assert.equal(ctx.withVia('/forums?x=1', 'PALETTE'), '/forums?x=1&via=PALETTE');
});

// oconeco-ui#412: 1-3 character queries match the start of a word in the name or keywords only.
const uiKit = { label: 'UI Kit', description: 'Component gallery', keywords: 'components' };
const appInfo = { label: 'App Info', description: 'Version, build and button details', keywords: 'about version' };
test('"ui" finds UI Kit but not App Info (build/button contain "ui" mid-word)', () => {
  assert.ok(score(uiKit, 'ui') > 0);
  assert.equal(score(appInfo, 'ui'), 0);
});
test('a short query does not read descriptions or paths', () => {
  assert.equal(score({ label: 'Alpha', description: 'zeta tools', path: '/zeta' }, 'zet'), 0);
});
test('a short query still matches a keyword word start', () => assert.ok(score(appInfo, 'abo') > 0));
test('a 4-character query keeps substring and description matching', () => {
  assert.ok(score(appInfo, 'butt') > 0);
});
