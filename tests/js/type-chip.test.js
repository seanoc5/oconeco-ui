// Run with: node --test tests/js/type-chip.test.js
// oconeco-ui#234. The record-kind map lives in three places that must not drift: RecordKinds.kt (server),
// js/type-chip.js (client) and the icon paths in entity-icons.html; css/type-chip.css has one rule per kind.
// This reads all four and compares them. No browser, no npm install.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const lib = path.join(__dirname, '../../oconeco-ui-lib/src/main');
const read = (p) => fs.readFileSync(path.join(lib, p), 'utf8');
const T = require(path.join(lib, 'resources/static/oconeco/js/type-chip.js'));
const kt = read('kotlin/com/oconeco/ui/kind/RecordKinds.kt');
const icons = read('resources/templates/oconeco/entity-icons.html');
const css = read('resources/static/oconeco/css/type-chip.css');

const ktKinds = [...kt.matchAll(/k\("([a-z]+)", "([^"]+)", Family\.(PLACE|CONTENT), "([a-z-]+)"\)/g)]
    .map((m) => ({ key: m[1], label: m[2], family: m[3].toLowerCase(), icon: m[4] }));

function iconMarkup(name) {
    const m = icons.match(new RegExp('<g th:case="\'' + name + '\'">([\\s\\S]*?)</g>'));
    assert.ok(m, 'entity-icons.html has no case for ' + name);
    return m[1].trim().replace(/>\s+</g, '><');
}

test('the Kotlin map has 16 kinds', () => assert.equal(ktKinds.length, 16));

test('the JS map has the same kinds, in the same order, with the same label and family', () => {
    assert.deepEqual(Object.keys(T.KINDS), ktKinds.map((k) => k.key));
    for (const k of ktKinds) {
        assert.equal(T.KINDS[k.key].label, k.label, k.key + ' label');
        assert.equal(T.KINDS[k.key].family, k.family, k.key + ' family');
    }
});

test('the JS icon markup is exactly the entity-icons entry the Kotlin map names', () => {
    for (const k of ktKinds) assert.equal(T.KINDS[k.key].icon, iconMarkup(k.icon), k.key + ' icon ' + k.icon);
});

test('the built-in aliases match', () => {
    const block = kt.match(/BUILT_IN_ALIASES[^=]*=\s*mapOf\(([\s\S]*?)\n    \)/);
    assert.ok(block, 'BUILT_IN_ALIASES not found in RecordKinds.kt');
    const ktAliases = Object.fromEntries([...block[1].matchAll(/"([a-z_]+)" to "([a-z]+)"/g)].map((m) => [m[1], m[2]]));
    assert.equal(Object.keys(ktAliases).length, 6);
    for (const [from, to] of Object.entries(ktAliases)) assert.equal(T.resolve(from).key, to, from);
});

test('css/type-chip.css has a colour rule for every kind and uses its token pair', () => {
    for (const k of ktKinds) {
        const rule = css.match(new RegExp('\\.type-chip\\[data-kind="' + k.key + '"\\]\\s*\\{([^}]*)\\}'));
        assert.ok(rule, 'no rule for ' + k.key);
        assert.match(rule[1], new RegExp('--k-fg:\\s*var\\(--kind-' + k.key + '\\)'));
        assert.match(rule[1], new RegExp('--k-bg:\\s*var\\(--kind-' + k.key + '-bg\\)'));
    }
});

test('themes.css gives every kind a text and a fill token in each of the three value sets', () => {
    const themes = read('resources/static/oconeco/css/themes.css');
    for (const k of ktKinds) {
        assert.equal((themes.match(new RegExp('^  --kind-' + k.key + ':\\s*#[0-9A-Fa-f]{6};', 'gm')) || []).length, 3, k.key + ' text');
        assert.equal((themes.match(new RegExp('^  --kind-' + k.key + '-bg:\\s*#[0-9A-Fa-f]{6};', 'gm')) || []).length, 3, k.key + ' fill');
        assert.ok(themes.includes('--color-kind-' + k.key + ': var(--kind-' + k.key + ');'));
        assert.ok(themes.includes('--color-kind-' + k.key + '-bg: var(--kind-' + k.key + '-bg);'));
    }
});

test('resolve: case, spaces and dashes fold; an app alias wins; unknown is neutral with its raw name', () => {
    assert.equal(T.resolve('Concept Node').key, 'concept');
    assert.equal(T.resolve('concept-hierarchy').key, 'hierarchy');
    assert.equal(T.resolve('page').key, 'screen');
    assert.equal(T.resolve('PAGE').key, 'screen');
    assert.equal(T.resolve('task', { task: 'item' }).key, 'item');
    const u = T.resolve('Podcast');
    assert.deepEqual([u.known, u.family, u.label], [false, 'neutral', 'Podcast']);
    assert.equal(T.resolve(null).label, 'Other');
});

test('keyOf: the first of type, kind, group that is present decides; an unknown type is not overridden by a group', () => {
    assert.equal(T.keyOf({ type: 'question', group: 'web' }), 'question');
    assert.equal(T.keyOf({ kind: 'page' }), 'page');
    assert.equal(T.keyOf({ kind: 'PAGE' }), 'PAGE');
    assert.equal(T.keyOf({ type: 'nonsense', group: 'web' }), '');
    assert.equal(T.keyOf({ group: 'web' }), 'web');
    assert.equal(T.keyOf({ group: 'content' }), '');
    assert.equal(T.keyOf(null), '');
});

test('the places use cooler hues than the content (family bands do not overlap)', () => {
    const themes = read('resources/static/oconeco/css/themes.css');
    // first value set = the shared light block; hue of #rrggbb
    const hue = (hex) => {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return (h * 60 + 360) % 360;
    };
    const first = (k) => themes.match(new RegExp('^  --kind-' + k + ':\\s*(#[0-9A-Fa-f]{6});', 'm'))[1];
    for (const k of ktKinds) {
        const h = hue(first(k.key));
        if (k.family === 'place') assert.ok(h >= 160 && h <= 260, k.key + ' hue ' + h);
        else assert.ok(h >= 290 || h <= 65, k.key + ' hue ' + h);
    }
});

