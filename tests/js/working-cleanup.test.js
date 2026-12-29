// Run with: node --test tests/js/working-cleanup.test.js
// Unit tests verifying working.js removes listeners in destroy() and stops timers/listeners on
// htmx:beforeCleanupElement so swapped fragments do not leak setInterval or keydown handlers (#310).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const workingPath = path.join(
  __dirname,
  '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/working.js'
);
const src = fs.readFileSync(workingPath, 'utf8');

function makeNode(tag, attrs = {}) {
  const listeners = new Map();
  const attrMap = new Map(Object.entries(attrs));
  const node = {
    tagName: tag.toUpperCase(),
    className: '',
    hidden: false,
    textContent: '',
    children: [],
    classList: { add: () => {} },
    setAttribute(k, v) { attrMap.set(k, String(v)); },
    getAttribute(k) { return attrMap.has(k) ? attrMap.get(k) : null; },
    hasAttribute(k) { return attrMap.has(k); },
    removeAttribute(k) { attrMap.delete(k); },
    toggleAttribute(k, force) {
      if (force) attrMap.set(k, '');
      else attrMap.delete(k);
    },
    appendChild(child) {
      node.children.push(child);
      return child;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (listeners.has(type)) listeners.get(type).delete(fn);
    },
    listenerCount(type) {
      return listeners.has(type) ? listeners.get(type).size : 0;
    },
    dispatch(type, evt = {}) {
      if (!listeners.has(type)) return;
      for (const fn of Array.from(listeners.get(type))) fn({ type, target: node, ...evt });
    },
    querySelectorAll(sel) {
      const m = sel.match(/^\[([^\]]+)\]$/);
      if (!m) return [];
      const attr = m[1];
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (c.hasAttribute(attr)) out.push(c);
          walk(c);
        }
      };
      walk(node);
      return out;
    },
    querySelector(sel) {
      return node.querySelectorAll(sel)[0] || null;
    },
  };
  return node;
}

function setupHarness() {
  const activeIntervals = new Set();
  let nextId = 1;
  const doc = makeNode('document');
  doc.createElement = (tag) => makeNode(tag);
  const reducedMql = makeNode('mql');
  reducedMql.matches = false;

  const win = {
    matchMedia: () => reducedMql,
  };
  const sandbox = {
    window: win,
    document: doc,
    WeakMap,
    Object,
    Math,
    Date,
    setInterval: () => {
      const id = nextId++;
      activeIntervals.add(id);
      return id;
    },
    clearInterval: (id) => {
      activeIntervals.delete(id);
    },
  };
  vm.runInNewContext(src, sandbox);
  return { win, doc, reducedMql, activeIntervals };
}

test('destroy() clears intervals and removes stop-button, escScope, and matchMedia listeners', () => {
  const { win, doc, reducedMql, activeIntervals } = setupHarness();
  const root = makeNode('div');
  const w = win.OconecoWorking.mount(root, { onStop: () => {}, escScope: doc });
  w.start('Thinking');

  assert.equal(activeIntervals.size, 2);
  assert.equal(doc.listenerCount('keydown'), 1);
  assert.equal(reducedMql.listenerCount('change'), 1);
  const stopBtn = root.querySelector('[data-working-stop]');
  assert.equal(stopBtn.listenerCount('click'), 1);

  w.destroy();
  assert.equal(activeIntervals.size, 0);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(reducedMql.listenerCount('change'), 0);
  assert.equal(stopBtn.listenerCount('click'), 0);
});

test('htmx:beforeCleanupElement on an ancestor container destroys mounted working indicators', () => {
  const { win, doc, reducedMql, activeIntervals } = setupHarness();
  const wrap = makeNode('div');
  const root = makeNode('div');
  wrap.appendChild(root);

  const w = win.OconecoWorking.mount(root, { onStop: () => {}, escScope: doc });
  w.start('Streaming');

  assert.equal(activeIntervals.size, 2);
  assert.equal(doc.listenerCount('keydown'), 1);
  assert.equal(reducedMql.listenerCount('change'), 1);

  doc.dispatch('htmx:beforeCleanupElement', { detail: { elt: wrap } });
  assert.equal(activeIntervals.size, 0);
  assert.equal(doc.listenerCount('keydown'), 0);
  assert.equal(reducedMql.listenerCount('change'), 0);

  // A late callback from an in-flight stream after HTMX teardown must not restart orphan timers.
  w.start('Late stream event');
  assert.equal(activeIntervals.size, 0);
});
