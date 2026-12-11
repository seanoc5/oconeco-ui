// Run with: node --test tests/js/palette-layout.test.js
// oconeco-ui#232: Places / Content grouping, the Flat and Grouped layouts, and paging of the record rows.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js'), 'utf8');
const m = src.match(/\/\/ BEGIN layout[^\n]*\n([\s\S]*?)\/\/ END layout/);
assert.ok(m, 'BEGIN layout / END layout markers not found');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.recordGroup = recordGroup; this.parseHasMore = parseHasMore; this.planResults = planResults; this.moreParams = moreParams; this.tabMoreFlags = tabMoreFlags; this.layoutKind = layoutKind; this.C = { FLAT_PAGE, GROUPED_FIRST, GROUPED_REQUEST, MORE_PAGE, PLACE_KINDS };', ctx);
const plain = (v) => JSON.parse(JSON.stringify(v));

const rec = (type, id, extra) => Object.assign({ kind: 'record', item: { type, id, title: type + ' ' + id } }, extra || {});
const groupOf = (r) => ctx.recordGroup(r.item);
const SHOWN = () => ({ flat: 20, PLACE: 5, CONTENT: 5 });

test('sizes: 20 per flat page, 5 per group to start, 50 asked for in the first grouped request', () => {
    assert.deepEqual(plain({ a: ctx.C.FLAT_PAGE, b: ctx.C.GROUPED_FIRST, c: ctx.C.GROUPED_REQUEST, d: ctx.C.MORE_PAGE }), { a: 20, b: 5, c: 50, d: 20 });
});

test('group: the server field wins, in any case', () => {
    assert.equal(ctx.recordGroup({ type: 'FORUM', group: 'CONTENT' }), 'CONTENT');
    assert.equal(ctx.recordGroup({ type: 'QUESTION', group: 'place' }), 'PLACE');
});

test('group: without the field the kind lists decide (seven Places, the rest Content)', () => {
    for (const k of ['Forum', 'CORPUS', 'topic', 'Concept hierarchy', 'Swarm desk', 'collection', 'VOCABULARY']) {
        assert.equal(ctx.recordGroup({ type: k }), 'PLACE', k);
    }
    for (const k of ['Document', 'QUESTION', 'Answer', 'comment', 'Item', 'Concept node', 'Term', 'WEB']) {
        assert.equal(ctx.recordGroup({ type: k }), 'CONTENT', k);
    }
    assert.equal(ctx.recordGroup({ type: 'something-new' }), 'CONTENT'); // unknown: a thing you read
    assert.equal(ctx.recordGroup({}), 'CONTENT');
    assert.equal(ctx.recordGroup(null), 'CONTENT');
});

test('group: an app alias maps its own key before the lists apply', () => {
    assert.equal(ctx.recordGroup({ type: 'swarm_thread' }, { swarm_thread: 'topic' }), 'PLACE');
    assert.equal(ctx.recordGroup({ type: 'task' }, { task: 'item' }), 'CONTENT');
    assert.equal(ctx.layoutKind('concept_hierarchy'), 'hierarchy');
});

test('hasMore: a boolean, an object per group, a groups array; absent means no paging', () => {
    assert.deepEqual(plain(ctx.parseHasMore({ hasMore: true })), { ALL: true, PLACE: true, CONTENT: true });
    assert.deepEqual(plain(ctx.parseHasMore({ hasMore: { PLACE: false, CONTENT: true } })), { ALL: true, PLACE: false, CONTENT: true });
    assert.deepEqual(plain(ctx.parseHasMore({ groups: [{ group: 'place', hasMore: true }, { group: 'CONTENT', hasMore: false }] })), { ALL: true, PLACE: true, CONTENT: false });
    const none = { ALL: false, PLACE: false, CONTENT: false };
    assert.deepEqual(plain(ctx.parseHasMore({ status: 'ok', results: [] })), none); // an older server
    assert.deepEqual(plain(ctx.parseHasMore(null)), none);
    assert.deepEqual(plain(ctx.parseHasMore({ hasMore: 'yes' })), none); // malformed is not "more"
});

test('flat: exact first, then screens and actions, then records in server order; 20 shown, the rest behind Load more', () => {
    const exact = [rec('Item', 'x')];
    const local = [{ kind: 'screen', item: { id: 's1' } }, { kind: 'screen', item: { id: 's2' } }];
    const records = []; for (let i = 0; i < 30; i++) records.push(rec('Question', i));
    const [flat] = ctx.planResults('flat', { pinned: exact, local, records, more: { ALL: false } }, SHOWN(), groupOf);
    assert.equal(flat.id, 'ALL');
    assert.equal(flat.rows.length, 20);
    assert.equal(flat.rows[0], exact[0]);
    assert.equal(flat.rows[1].item.id, 's1');
    assert.equal(flat.rows[3].item.id, 0);
    assert.equal(flat.hidden, 13);
    assert.equal(flat.more, true); // loaded rows still hidden, even though the server has no more
});

test('flat: Load more shows only when rows are hidden or the server says there are more', () => {
    const few = { pinned: [], local: [], records: [rec('Forum', 1)], more: { ALL: false } };
    assert.equal(ctx.planResults('flat', few, SHOWN(), groupOf)[0].more, false);
    assert.equal(ctx.planResults('flat', Object.assign({}, few, { more: { ALL: true } }), SHOWN(), groupOf)[0].more, true);
    assert.equal(ctx.planResults('flat', Object.assign({}, few, { more: undefined }), SHOWN(), groupOf)[0].more, false);
});

test('grouped: Places then Content, 5 each to start, exact matches above both without a header', () => {
    const places = []; for (let i = 0; i < 8; i++) places.push(rec('Forum', 'f' + i));
    const content = []; for (let i = 0; i < 7; i++) content.push(rec('Answer', 'a' + i));
    const records = content.slice(0, 3).concat(places, content.slice(3)); // server order interleaves them
    const exact = [rec('Item', '850A')];
    const local = [{ kind: 'screen', item: { id: 's1' } }];
    const sections = ctx.planResults('grouped', { pinned: exact, local, records, more: { PLACE: false, CONTENT: true } }, SHOWN(), groupOf);
    assert.deepEqual(plain(sections.map((s) => s.id)), ['PIN', 'PLACE', 'CONTENT']);
    assert.equal(sections[0].rows[0], exact[0]);
    assert.equal(sections[1].rows.length, 5);
    assert.equal(sections[1].rows[0].item.id, 's1'); // screens lead the Places group
    assert.equal(sections[1].hidden, 4); // 1 screen + 8 forums, 5 shown
    assert.equal(sections[2].rows.length, 5);
    assert.equal(sections[2].hidden, 2);
    assert.equal(sections[2].more, true);
});

test('grouped: a group with nothing hidden and no server more has no Load more; the other group is unaffected', () => {
    const records = [rec('Forum', 1), rec('Question', 2)];
    const sections = ctx.planResults('grouped', { pinned: [], local: [], records, more: { PLACE: false, CONTENT: true } }, SHOWN(), groupOf);
    assert.deepEqual(plain(sections.map((s) => s.id)), ['PLACE', 'CONTENT']); // no PIN section without exact rows
    assert.equal(sections[0].more, false);
    assert.equal(sections[1].more, true);
});

test('grouped: raising one group\'s budget shows more of that group only', () => {
    const records = []; for (let i = 0; i < 30; i++) records.push(rec('Term', i), rec('Forum', 'p' + i));
    const shown = SHOWN(); shown.CONTENT += ctx.C.MORE_PAGE;
    const sections = ctx.planResults('grouped', { pinned: [], local: [], records, more: {} }, shown, groupOf);
    assert.equal(sections.find((s) => s.id === 'CONTENT').rows.length, 25);
    assert.equal(sections.find((s) => s.id === 'PLACE').rows.length, 5);
});

test('paging params: the next page asks from the rows already loaded, and a group bucket names its group', () => {
    const loaded = { ALL: 20, PLACE: 7, CONTENT: 13 };
    assert.deepEqual(plain(ctx.moreParams('ALL', loaded)), { limit: 20, offset: 20 });
    assert.deepEqual(plain(ctx.moreParams('PLACE', loaded)), { limit: 20, offset: 7, group: 'PLACE' });
    assert.deepEqual(plain(ctx.moreParams('CONTENT', loaded)), { limit: 20, offset: 13, group: 'CONTENT' });
    assert.deepEqual(plain(ctx.moreParams('CONTENT', {})), { limit: 20, offset: 0, group: 'CONTENT' });
    // a one-group tab (Places) pages its ALL bucket within its own group
    assert.deepEqual(plain(ctx.moreParams('ALL', loaded, 'PLACE')), { limit: 20, offset: 20, group: 'PLACE' });
});

test('a one-group tab drives Load more from its own group flag, not the mixed total', () => {
    const more = ctx.parseHasMore({ hasMore: { PLACE: false, CONTENT: true } }); // ALL is true: Content has more
    assert.equal(more.ALL, true);
    assert.equal(plain(ctx.tabMoreFlags(more, 'PLACE')).ALL, false);
    assert.equal(plain(ctx.tabMoreFlags(more, 'CONTENT')).ALL, true);
    assert.equal(plain(ctx.tabMoreFlags(more, null)).ALL, true);
});
