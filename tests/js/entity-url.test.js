// Run with: node --test tests/js/entity-url.test.js
// corpusminder#2702 / oconeco-ui#78: the records call sends the viewed forum as forumId, and omits it off forum pages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js'), 'utf8');
const m = src.match(/\/\/ BEGIN entity-url[^\n]*\n([\s\S]*?)\/\/ END entity-url/);
assert.ok(m, 'BEGIN entity-url / END entity-url markers not found');
const ctx = {};
vm.runInNewContext("var ENTITY_ENDPOINT = '/api/nav/palette/entities';\n" + m[1] + '\nthis.entityUrl = entityUrl;', ctx);

test('a forum page adds forumId', () => {
  assert.equal(ctx.entityUrl('a b', 12), '/api/nav/palette/entities?q=a%20b&forumId=12');
});
test('off forum pages the param is omitted', () => {
  assert.equal(ctx.entityUrl('x', undefined), '/api/nav/palette/entities?q=x');
});

// oconeco-ui#232: paging. limit, offset and group are added only when given; an older server ignores them.
test('paging adds limit, offset (even 0) and group only when given', () => {
  assert.equal(ctx.entityUrl('x', undefined, { limit: 20 }), '/api/nav/palette/entities?q=x&limit=20');
  assert.equal(ctx.entityUrl('x', 3, { limit: 20, offset: 40, group: 'PLACE' }), '/api/nav/palette/entities?q=x&forumId=3&limit=20&offset=40&group=PLACE');
  assert.equal(ctx.entityUrl('x', undefined, { limit: 20, offset: 0 }), '/api/nav/palette/entities?q=x&limit=20&offset=0'); // offset=0 is sent: any offset puts the server in paged mode (it then sends hasMore)
  assert.equal(ctx.entityUrl('x', undefined, null), '/api/nav/palette/entities?q=x');
});
