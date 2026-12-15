// Run with: node --test tests/js/omnibar-features.test.js
// Runs the BEGIN features ... END features block of command-palette.js on its own: which optional
// omnibar modes an app opted into through data-omnibar-features, and what that does to the Tab
// cycle and the first-character prefixes. corpusminder lists all three, so its omnibar is unchanged;
// an app that lists none (SAMlytics) gets Command only. No npm install needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/command-palette.js');
const src = fs.readFileSync(file, 'utf8');
const m = src.match(/\/\/ BEGIN features[^\n]*\n([\s\S]*?)\/\/ END features/);
assert.ok(m, 'BEGIN features / END features markers not found in command-palette.js');
const ctx = {};
vm.runInNewContext(m[1] + '\nthis.parseFeatures = parseFeatures; this.enabledModes = enabledModes; this.enabledPrefixes = enabledPrefixes; this.blankQueryEntries = blankQueryEntries; this.heuresisTabs = heuresisTabs; this.heuresisTabFor = heuresisTabFor; this.heuresisStep = heuresisStep; this.heuresisGeometry = heuresisGeometry;', ctx);
const plain = (v) => JSON.parse(JSON.stringify(v)); // the vm context has its own Object prototype

const ALL = 'search ask jump';

test('modes on (corpusminder): all three features, Tab cycles command, search, ask', () => {
    const f = ctx.parseFeatures(ALL);
    assert.deepEqual(plain(f), { search: true, ask: true, glossary: false, jump: true, browse: false, heuresis: false, recent: false });
    assert.deepEqual(plain(ctx.enabledModes(f)), ['command', 'search', 'ask']);
    assert.deepEqual(plain(ctx.enabledPrefixes(f)), { '>': 'command', '?': 'ask', '#': 'search' });
});

test('modes off (an app with no attribute): Command only, only the ">" prefix', () => {
    for (const attr of [undefined, null, '', '   ']) {
        const f = ctx.parseFeatures(attr);
        assert.deepEqual(plain(f), { search: false, ask: false, glossary: false, jump: false, browse: false, heuresis: false, recent: false });
        assert.deepEqual(plain(ctx.enabledModes(f)), ['command']);
        assert.deepEqual(plain(ctx.enabledPrefixes(f)), { '>': 'command' });
    }
});

test('Search alone: "#" and Tab reach Search; "?" is an ordinary character', () => {
    const f = ctx.parseFeatures('search');
    assert.deepEqual(plain(ctx.enabledModes(f)), ['command', 'search']);
    assert.deepEqual(plain(ctx.enabledPrefixes(f)), { '>': 'command', '#': 'search' });
});

test('Ask alone: "?" and Tab reach Ask; "#" is an ordinary character', () => {
    const f = ctx.parseFeatures('ask');
    assert.deepEqual(plain(ctx.enabledModes(f)), ['command', 'ask']);
    assert.deepEqual(plain(ctx.enabledPrefixes(f)), { '>': 'command', '?': 'ask' });
});

test('mode order is fixed whatever order the attribute lists them in', () => {
    assert.deepEqual(plain(ctx.enabledModes(ctx.parseFeatures('ask search'))), ['command', 'search', 'ask']);
});

test('commas, case and unknown words are tolerated', () => {
    const f = ctx.parseFeatures('Search,ASK  bogus');
    assert.deepEqual(plain(f), { search: true, ask: true, glossary: false, jump: false, browse: false, heuresis: false, recent: false });
});

test('jump is independent of the two modes', () => {
    const f = ctx.parseFeatures('jump');
    assert.deepEqual(plain(f), { search: false, ask: false, glossary: false, jump: true, browse: false, heuresis: false, recent: false });
    assert.deepEqual(plain(ctx.enabledModes(f)), ['command']);
});

test('the source reads the attributes it documents', () => {
    assert.match(src, /getAttribute\('data-omnibar-features'\)/);
    assert.match(src, /getAttribute\('data-omnibar-storage-key'\)/);
    assert.match(src, /getAttribute\('data-recent-url'\)/);
});

const E = (id) => ({ id, name: id });
const PAYLOAD = ['a', 'b', 'c', 'd'].map(E);
const ids = (rows) => plain(rows.map((e) => e.id));

test('blank query without browse is Resume then recents, as before (corpusminder)', () => {
    assert.deepEqual(ids(ctx.blankQueryEntries(E('resume'), ['c', 'zzz', 'a'], PAYLOAD, false, 20)), ['resume', 'c', 'a']);
    assert.deepEqual(ids(ctx.blankQueryEntries(null, [], PAYLOAD, false, 20)), [], 'no recents, no resume: nothing listed');
    assert.deepEqual(ids(ctx.blankQueryEntries(E('resume'), ['a', 'b', 'c'], PAYLOAD, false, 2)), ['resume', 'a'], 'capped at max');
});

test('blank query with browse lists Resume, recents, then every other screen in payload order, uncapped', () => {
    assert.deepEqual(ids(ctx.blankQueryEntries(null, [], PAYLOAD, true, 2)), ['a', 'b', 'c', 'd']);
    assert.deepEqual(ids(ctx.blankQueryEntries(E('resume'), ['c'], PAYLOAD, true, 20)), ['resume', 'c', 'a', 'b', 'd']);
});

test('browse is parsed and independent of the modes', () => {
    const f = ctx.parseFeatures('browse');
    assert.deepEqual(plain(f), { search: false, ask: false, glossary: false, jump: false, browse: true, heuresis: false, recent: false });
    assert.deepEqual(plain(ctx.enabledModes(f)), ['command']);
});

// Heuresis (working title, proposal docs/proposals/2026-11-30-omnibar-tabs.md, build step 1).
test('heuresis: opt-in word; tabs follow the opted-in endpoints', () => {
    assert.equal(ctx.parseFeatures('search ask jump heuresis').heuresis, true);
    assert.equal(ctx.parseFeatures(ALL).heuresis, false);
    assert.deepEqual(plain(ctx.heuresisTabs(ctx.parseFeatures('search ask jump heuresis')).map((t) => t.id)), ['all', 'places', 'content', 'web', 'ask']); // issue #232: no Records tab, Places before Content
    assert.deepEqual(plain(ctx.heuresisTabs(ctx.parseFeatures('search ask heuresis')).map((t) => t.id)), ['all', 'places', 'content', 'web', 'ask']);
    assert.deepEqual(plain(ctx.heuresisTabs(ctx.parseFeatures('ask heuresis')).map((t) => t.id)), ['all', 'places', 'ask']); // Content needs search
    // SAMlytics and civicstrata (no Ask endpoint): All and Places only
    assert.deepEqual(plain(ctx.heuresisTabs(ctx.parseFeatures('heuresis')).map((t) => t.id)), ['all', 'places']);
});

test('heuresis: modes map onto tabs; a frozen Search is Content, any frozen Command is Places', () => {
    assert.equal(ctx.heuresisTabFor('command', false), 'all');
    assert.equal(ctx.heuresisTabFor('search', false), 'all');
    assert.equal(ctx.heuresisTabFor('search', true), 'content');
    assert.equal(ctx.heuresisTabFor('command', true), 'places');
    assert.equal(ctx.heuresisTabFor('command', true, 'jump'), 'places'); // `g f`: jump rows only, still the Places tab
    assert.equal(ctx.heuresisTabFor('command', false, 'places'), 'all'); // the filter only applies to a frozen tab
    assert.equal(ctx.heuresisTabFor('ask', true), 'ask');
    // step 2b: a frozen Search with the forced-web flag is the Web tab; the flag means nothing elsewhere
    assert.equal(ctx.heuresisTabFor('search', true, null, true), 'web');
    assert.equal(ctx.heuresisTabFor('search', true, null, false), 'content');
    assert.equal(ctx.heuresisTabFor('search', false, null, true), 'all');
    assert.equal(ctx.heuresisTabFor('command', true, null, true), 'places');
});

test('heuresis: the Web tab sits between Content and Ask, needs the search word, and carries the web flag', () => {
    const tabs = Array.from(ctx.heuresisTabs(ctx.parseFeatures('search ask jump heuresis')));
    assert.deepEqual(plain(tabs.map((t) => t.id)), ['all', 'places', 'content', 'web', 'ask']);
    const web = tabs.find((t) => t.id === 'web');
    assert.equal(web.web, true);
    assert.equal(web.mode, 'search');
    assert.equal(web.frozen, true);
    assert.equal(tabs.find((t) => t.id === 'content').web, undefined);
    assert.deepEqual(plain(ctx.heuresisTabs(ctx.parseFeatures('ask jump heuresis')).map((t) => t.id)), ['all', 'places', 'ask']); // no search word, no Content and no Web
});

test('heuresis: Alt+arrows step through the tabs and wrap', () => {
    const tabs = ctx.heuresisTabs(ctx.parseFeatures('ask heuresis'));
    assert.equal(ctx.heuresisStep(tabs, 'all', 1), 'places');
    assert.equal(ctx.heuresisStep(tabs, 'ask', 1), 'all');
    assert.equal(ctx.heuresisStep(tabs, 'all', -1), 'ask');
    assert.equal(ctx.heuresisStep(ctx.heuresisTabs(ctx.parseFeatures('heuresis')), 'ask', 1), 'places'); // unknown tab starts from All
});

test('heuresis: geometry centres by default and clamps a saved box onto the screen', () => {
    assert.deepEqual(plain(ctx.heuresisGeometry({}, 1600, 1000)), { leftPx: 416, topPx: 120, widthPx: 768, heightPx: 512 });
    // saved off-screen (a bigger monitor last time): pulled back inside a 16px gutter
    assert.deepEqual(plain(ctx.heuresisGeometry({ leftPx: 3000, topPx: -50, widthPx: 900, heightPx: 600 }, 1600, 1000)),
        { leftPx: 684, topPx: 16, widthPx: 900, heightPx: 600 });
    // phone width: the dialog fits with a 16px gutter each side
    const phone = ctx.heuresisGeometry({}, 375, 700);
    assert.equal(phone.widthPx, 343);
    assert.equal(phone.leftPx, 16);
});

test('glossary: opt-in word adds the mode last, the "=" prefix and a Glossary tab; off by default', () => {
    const f = ctx.parseFeatures('search ask glossary');
    assert.equal(f.glossary, true);
    assert.deepEqual(plain(ctx.enabledModes(f)), ['command', 'search', 'ask', 'glossary']);
    assert.deepEqual(plain(ctx.enabledPrefixes(f)), { '>': 'command', '?': 'ask', '#': 'search', '=': 'glossary' });
    assert.deepEqual(plain(ctx.heuresisTabs(f)).map((t) => t.id), ['all', 'places', 'content', 'web', 'ask', 'glossary']);
    assert.equal(ctx.heuresisTabFor('glossary', true, null, false), 'glossary');
    const off = ctx.parseFeatures(ALL);
    assert.equal(ctx.enabledPrefixes(off)['='], undefined);
    assert.ok(!plain(ctx.heuresisTabs(off)).some((t) => t.id === 'glossary'));
});

test('recent: opt-in word adds the Recent tab to Heuresis without changing non-Heuresis modes/prefixes; off by default', () => {
    const f = ctx.parseFeatures('search ask jump heuresis recent');
    assert.equal(f.recent, true);
    assert.deepEqual(plain(ctx.enabledModes(f)), ['command', 'search', 'ask']);
    assert.deepEqual(plain(ctx.enabledPrefixes(f)), { '>': 'command', '?': 'ask', '#': 'search' });
    assert.deepEqual(plain(ctx.heuresisTabs(f)).map((t) => t.id), ['all', 'places', 'content', 'web', 'ask', 'recent']);
    assert.equal(ctx.heuresisTabFor('recent', true, null, false), 'recent');
    const off = ctx.parseFeatures('search ask jump heuresis');
    assert.equal(off.recent, false);
    assert.ok(!plain(ctx.heuresisTabs(off)).some((t) => t.id === 'recent'));
});
