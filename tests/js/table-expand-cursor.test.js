// Run with: node --test tests/js/table-expand-cursor.test.js
// j/k from a panel that holds no table (issue #506, rule UI-KEY-21; one-table exception included). Uses a small fake DOM with
// document order; real focus and visibility are covered by specs/multi-table-keys.spec.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(
  __dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/table-expand.js'), 'utf8');

function el(tag, id, attrs, kids) {
  const a = attrs || {};
  const n = {
    tagName: tag.toUpperCase(), id, parent: null, children: [], rendered: true, hiddenClass: false, order: 0,
    classList: { contains: (c) => c === 'hidden' && n.hiddenClass },
    getAttribute: (k) => (k in a ? a[k] : null),
    hasAttribute: (k) => k in a,
    getClientRects: () => (n.rendered ? [{ width: 1, height: 1 }] : []),
    matches(sel) {
      if (sel === 'table[data-table-expand]') return n.tagName === 'TABLE' && 'data-table-expand' in a;
      if (sel === '[data-panel]') return 'data-panel' in a;
      if (sel === '[data-default-table]') return 'data-default-table' in a;
      return false;
    },
    closest(sel) {
      for (let c = n; c; c = c.parent) if (c.matches && c.matches(sel)) return c;
      return null;
    },
    contains(o) { for (let c = o; c; c = c.parent) if (c === n) return true; return false; },
    compareDocumentPosition(o) { return o.order > n.order ? 4 : 2; },
    querySelectorAll(sel) {
      const out = [];
      (function walk(p) {
        for (const c of p.children) {
          if (sel === 'tbody > tr' ? (p.tagName === 'TBODY' && c.tagName === 'TR') : c.matches(sel)) out.push(c);
          walk(c);
        }
      })(n);
      return out;
    },
    querySelector: (sel) => n.querySelectorAll(sel)[0] || null,
    focus() { doc.activeElement = n; },
    scrollIntoView() {}, setAttribute() {}, removeAttribute() {},
    dataset: {},
  };
  (kids || []).forEach((k) => { k.parent = n; n.children.push(k); });
  return n;
}
const table = (id, rows) => el('table', id, { 'data-table-expand': 'kit' }, [
  el('tbody', '', {}, Array.from({ length: rows }, (_, i) => el('tr', `${id}-row-${i}`)))]);
const panel = (id, ...kids) => el('section', id, { 'data-panel': '' }, [el('button', id + '-toggle'), ...kids]);

let doc;
function boot(mainKids, mainAttrs) {
  const handlers = {};
  const main = el('main', 'm', mainAttrs || {}, mainKids);
  doc = { activeElement: null, addEventListener() {}, getElementById: () => null };
  doc.body = el('body', '', {}, [main]);
  let i = 0;
  (function number(n) { n.order = i++; n.children.forEach(number); })(doc.body);
  doc.querySelectorAll = (s) => doc.body.querySelectorAll(s);
  doc.querySelector = (s) => doc.body.querySelector(s);
  const win = {
    setTimeout, clearTimeout, addEventListener() {}, htmx: { onLoad() {} },
    keymap: { register: (d) => { handlers[d.id] = d.handler; }, isTypingTarget: () => false, keepsArrowKeys: () => false },
  };
  vm.runInNewContext(src, { window: win, document: doc, WeakSet, Map, Array, Date, setTimeout, clearTimeout,
    CustomEvent: function () {}, Node: { DOCUMENT_POSITION_FOLLOWING: 4 } });
  return {
    main,
    press(key, from) {
      doc.activeElement = from || doc.body;
      const ev = { key, target: doc.activeElement, preventDefault() {} };
      handlers[key === 'j' ? 'table-expand.cursor-down' : 'table-expand.cursor-up'](ev);
      return doc.activeElement.id;
    },
  };
}

// Alpha (table a) | Notes (no table) | Beta (table b, 3 rows) | Gamma (table c)
function page(extra) {
  const a = table('a', 3), b = table('b', 3), c = table('c', 2);
  const notes = panel('notes', el('p', 'txt'));
  return { a, b, c, notes, ui: boot([panel('pa', a), notes, panel('pb', b), panel('pc', c)].concat(extra || []), {}) };
}

test('j on a panel without a table enters the first row of the next table, not the page\'s first', () => {
  const p = page();
  assert.equal(p.ui.press('j', p.notes.children[0]), 'b-row-0');
});

test('k on a panel without a table enters the last row of the previous table', () => {
  const p = page();
  assert.equal(p.ui.press('k', p.notes.children[0]), 'a-row-2');
});

test('nothing focused: j still enters the first visible table, data-default-table still wins', () => {
  const p = page();
  assert.equal(p.ui.press('j'), 'a-row-0');
  const q = boot([panel('pa', table('a', 2)), panel('pb', table('b', 2))], { 'data-default-table': 'b' });
  assert.equal(q.press('j'), 'b-row-0');
});

test('focus outside any panel keeps today\'s behaviour (default table)', () => {
  const a = table('a', 2), b = table('b', 2), outside = el('button', 'out');
  const ui = boot([panel('pa', a), outside, panel('pb', b)]);
  assert.equal(ui.press('j', outside), 'a-row-0');
});

test('two or more tables, none in that direction: does nothing', () => {
  const lead = panel('lead'), trail = panel('trail');
  const ui = boot([lead, panel('pa', table('a', 2)), panel('pb', table('b', 2)), trail]);
  assert.equal(ui.press('k', lead.children[0]), 'lead-toggle');
  assert.equal(ui.press('j', trail.children[0]), 'trail-toggle');
});

test('exactly one table: j and k from a text-only panel enter its first row, either side (issue #506)', () => {
  const before = panel('before'), after = panel('after');
  const ui = boot([before, panel('pa', table('a', 3)), after]);
  assert.equal(ui.press('j', after.children[0]), 'a-row-0');
  assert.equal(ui.press('k', after.children[0]), 'a-row-0');
  assert.equal(ui.press('j', before.children[0]), 'a-row-0');
  assert.equal(ui.press('k', before.children[0]), 'a-row-0');
});

test('exactly one visible table (others hidden): still enters it from a text-only panel', () => {
  const notes = panel('notes'), hidden = table('b', 2);
  hidden.rendered = false;
  const ui = boot([panel('pa', table('a', 2)), notes, panel('pb', hidden)]);
  assert.equal(ui.press('j', notes.children[0]), 'a-row-0');
  assert.equal(ui.press('k', notes.children[0]), 'a-row-0');
});

test('exactly one table, but its panel is folded: the folded-panel rule still wins (issue #164)', () => {
  const folded = table('a', 2), pa = panel('pa', folded);
  folded.rendered = false;
  const ui = boot([pa, panel('notes')]);
  assert.equal(ui.press('j', pa.children[0]), 'pa-toggle');
});

test('tables that are hidden or in a folded panel are skipped', () => {
  const a = table('a', 2), folded = table('b', 2), shown = table('c', 2), notes = panel('notes');
  folded.rendered = false;
  const ui = boot([panel('pa', a), notes, panel('pb', folded), panel('pc', shown)]);
  assert.equal(ui.press('j', notes.children[0]), 'c-row-0');
  assert.equal(ui.press('k', notes.children[0]), 'a-row-1');
  shown.rendered = false; // now one table: j enters it at the top
  assert.equal(ui.press('j', notes.children[0]), 'a-row-0');
});

test('a panel whose tables are all folded still does nothing (issue #164)', () => {
  const a = table('a', 2), folded = table('b', 2), pb = panel('pb', folded);
  folded.rendered = false;
  const ui = boot([panel('pa', a), pb, panel('pc', table('c', 2))]);
  assert.equal(ui.press('j', pb.children[0]), 'pb-toggle');
  assert.equal(ui.press('k', pb.children[0]), 'pb-toggle');
});

test('nested panels: a table-less inner panel steps to the neighbours in document order', () => {
  const a = table('a', 2), b = table('b', 2), inner = panel('inner', el('p', 'txt'));
  const outer = panel('outer', a, inner, b);
  const ui = boot([outer]);
  assert.equal(ui.press('j', inner.children[0]), 'b-row-0');
  assert.equal(ui.press('k', inner.children[0]), 'a-row-1');
});

test('nested panels: a table-less outer panel whose tables sit in inner panels enters them', () => {
  const a = table('a', 2), inner = panel('inner', a), outer = panel('outer', inner);
  const ui = boot([outer, panel('pz', table('z', 2))]);
  assert.equal(ui.press('j', outer.children[0]), 'a-row-0');
});

test('ArrowDown/ArrowUp from a table-less panel still do not enter a table (issue #333)', () => {
  const p = page();
  assert.equal(p.ui.press('ArrowDown', p.notes.children[0]), 'notes-toggle');
});
