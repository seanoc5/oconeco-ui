// Run with: node --test tests/js/table-expand-cleanup.test.js
// Unit tests verifying table-expand.js ResizeObserver cleanup on htmx:beforeCleanupElement (oconeco-ui#303).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const tableExpandPath = path.join(
  __dirname,
  '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/table-expand.js'
);
const src = fs.readFileSync(tableExpandPath, 'utf8');

function makeNode(tag, id = '', attrs = {}, children = []) {
  const listeners = new Map();
  const dataset = {};
  const attributes = new Map(Object.entries(attrs));
  for (const [k, v] of attributes.entries()) {
    if (k.startsWith('data-')) {
      const prop = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      dataset[prop] = String(v);
    }
  }
  const datasetProxy = new Proxy(dataset, {
    set(target, prop, value) {
      const str = String(value);
      target[prop] = str;
      const attr = 'data-' + String(prop).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
      attributes.set(attr, str);
      return true;
    },
    deleteProperty(target, prop) {
      delete target[prop];
      const attr = 'data-' + String(prop).replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
      attributes.delete(attr);
      return true;
    },
  });

  const node = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    id,
    dataset: datasetProxy,
    parent: null,
    children: [],
    classList: {
      contains: () => false,
      add: () => {},
      remove: () => {},
    },
    style: {
      setProperty: () => {},
      removeProperty: () => {},
    },
    getAttribute(name) {
      return attributes.has(name) ? attributes.get(name) : null;
    },
    setAttribute(name, val) {
      const str = String(val);
      attributes.set(name, str);
      if (name.startsWith('data-')) {
        const prop = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        dataset[prop] = str;
      }
    },
    hasAttribute(name) {
      return attributes.has(name);
    },
    removeAttribute(name) {
      attributes.delete(name);
      if (name.startsWith('data-')) {
        const prop = name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        delete dataset[prop];
      }
    },
    getClientRects() {
      return [{ width: 800, height: 40 }];
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners.has(type)) return;
      listeners.set(type, listeners.get(type).filter((f) => f !== fn));
    },
    dispatch(type, eventInit = {}) {
      const evt = { type, target: node, detail: eventInit.detail || null, ...eventInit };
      (listeners.get(type) || []).slice().forEach((fn) => fn(evt));
    },
    matches(selector) {
      if (selector === 'table[data-table-expand]') {
        return node.tagName === 'TABLE' && attributes.has('data-table-expand');
      }
      if (selector === '[data-table-expand-watched="true"]') {
        return attributes.get('data-table-expand-watched') === 'true';
      }
      if (selector === '[data-table-expand-watched]') {
        return attributes.has('data-table-expand-watched');
      }
      if (selector === '[data-table-expand-bound]') {
        return attributes.has('data-table-expand-bound');
      }
      return false;
    },
    querySelectorAll(selector) {
      const out = [];
      const walk = (parent) => {
        for (const c of parent.children) {
          if (selector === 'tbody > tr') {
            if (parent.tagName === 'TBODY' && c.tagName === 'TR') out.push(c);
          } else if (c.matches(selector)) {
            out.push(c);
          }
          walk(c);
        }
      };
      walk(node);
      return out;
    },
    querySelector(selector) {
      return node.querySelectorAll(selector)[0] || null;
    },
    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === node) return true;
        cur = cur.parent;
      }
      return false;
    },
    append(...kids) {
      for (const k of kids) {
        k.parent = node;
        node.children.push(k);
      }
      return node;
    },
  };
  node.append(...children);
  return node;
}

function setupHarness() {
  const observed = [];
  const unobserved = [];
  const liveObserved = new Set();

  class FakeResizeObserver {
    observe(target) {
      observed.push(target);
      liveObserved.add(target);
    }
    unobserve(target) {
      unobserved.push(target);
      liveObserved.delete(target);
    }
    disconnect() {
      liveObserved.clear();
    }
  }

  const doc = makeNode('document');
  const body = makeNode('body');
  doc.body = body;
  doc.activeElement = body;
  doc.append(body);
  doc.getElementById = (id) => {
    let hit = null;
    const walk = (n) => {
      for (const c of n.children) {
        if (c.id === id && !hit) hit = c;
        walk(c);
      }
    };
    walk(doc);
    return hit;
  };

  let onLoadCb = null;
  const win = {
    ResizeObserver: FakeResizeObserver,
    setTimeout,
    clearTimeout,
    addEventListener: () => {},
    htmx: {
      onLoad(fn) {
        onLoadCb = fn;
      },
    },
    keymap: {
      register: () => true,
      pushLayer: () => {},
      popLayer: () => {},
      isTypingTarget: () => false,
      keepsArrowKeys: () => false,
    },
  };

  const sandbox = {
    window: win,
    document: doc,
    WeakSet,
    Map,
    Array,
    CustomEvent: function CustomEvent(type, init) {
      this.type = type;
      this.detail = (init && init.detail) || null;
    },
    setTimeout,
    clearTimeout,
    Date,
  };
  vm.runInNewContext(src, sandbox);
  return { doc, body, observed, unobserved, liveObserved, fireOnLoad: (el) => onLoadCb(el) };
}

test('unobserves a directly targeted watched table and clears dataset.tableExpandWatched', () => {
  const { doc, body, observed, unobserved, liveObserved, fireOnLoad } = setupHarness();
  const t1 = makeNode('table', 't1', { 'data-table-expand': 'kit' });
  const t2 = makeNode('table', 't2', { 'data-table-expand': 'inline' });
  body.append(t1, t2);

  fireOnLoad(body);
  assert.deepEqual(observed, [t1, t2]);
  assert.equal(t1.dataset.tableExpandWatched, 'true');
  assert.equal(t2.dataset.tableExpandWatched, 'true');
  assert.equal(liveObserved.size, 2);

  doc.dispatch('htmx:beforeCleanupElement', { target: t1, detail: { elt: t1 } });
  assert.deepEqual(unobserved, [t1]);
  assert.equal(t1.dataset.tableExpandWatched, undefined);
  assert.equal(t2.dataset.tableExpandWatched, 'true');
  assert.equal(liveObserved.has(t1), false);
  assert.equal(liveObserved.has(t2), true);
});

test('unobserves every watched descendant table inside a swapped container without duplicate calls on recursive child cleanup', () => {
  const { doc, body, observed, unobserved, liveObserved, fireOnLoad } = setupHarness();
  const nested = makeNode('table', 'nested-t', { 'data-table-expand': 'inline' });
  const t1 = makeNode('table', 'desk-t1', { 'data-table-expand': 'kit' }, [
    makeNode('tbody', '', {}, [makeNode('tr', 'desk-t1-detail-row-1', {}, [makeNode('td', '', {}, [nested])])]),
  ]);
  const t2 = makeNode('table', 'desk-t2', { 'data-table-expand': 'inline' });
  const wrap = makeNode('div', 'desk-wrap', {}, [t1, t2]);
  const outside = makeNode('table', 'outside-t', { 'data-table-expand': 'kit' });
  body.append(wrap, outside);

  fireOnLoad(body);
  assert.equal(observed.length, 4);
  assert.equal(liveObserved.size, 4);

  // Simulate HTMX's cleanUpElement(wrap): fires on wrap first, then recursively on every child element.
  const cleanUpRecursively = (el) => {
    doc.dispatch('htmx:beforeCleanupElement', { target: el, detail: { elt: el } });
    for (const child of el.children) cleanUpRecursively(child);
  };
  cleanUpRecursively(wrap);

  assert.deepEqual(unobserved, [t1, nested, t2]);
  assert.equal(t1.dataset.tableExpandWatched, undefined);
  assert.equal(nested.dataset.tableExpandWatched, undefined);
  assert.equal(t2.dataset.tableExpandWatched, undefined);
  assert.equal(outside.dataset.tableExpandWatched, 'true');
  assert.deepEqual(Array.from(liveObserved), [outside]);
});
