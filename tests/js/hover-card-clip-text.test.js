// Run with: node --test tests/js/hover-card-clip-text.test.js
// Pulls the BEGIN clip-text ... END clip-text block out of hover-card.js and checks it without a
// browser or npm install (oconeco-ui#286): zero-whitespace stacked spans inside .flex-col (such as
// Cell.dateStacked) and .block, plus dt/dd/blockquote, stay space-separated in #<tableId>-clip-card.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const hoverCardPath = path.join(
  __dirname,
  '../../oconeco-ui-lib/src/main/resources/static/oconeco/js/hover-card.js'
);
const tableTplPath = path.join(
  __dirname,
  '../../oconeco-ui-lib/src/main/resources/templates/oconeco/table.html'
);

const src = fs.readFileSync(hoverCardPath, 'utf8');
const m = src.match(/\/\/ BEGIN clip-text[^\n]*\n([\s\S]*?)\/\/ END clip-text/);
assert.ok(m, 'BEGIN clip-text / END clip-text markers not found in hover-card.js');
const ctx = {};
vm.runInNewContext('var CLIP_MAX_CHARS = 400;\n' + m[1] + '\nthis.clipText = clipText;', ctx);

// Minimal DOM tree node supporting cloneNode(true), querySelectorAll, remove, replaceWith, prepend,
// append, and textContent so clipText() runs unmodified in dependency-free node:test.
function makeText(value, parent = null) {
  return {
    nodeType: 3,
    text: String(value),
    parent,
    get textContent() {
      return this.text;
    },
    cloneNode() {
      return makeText(this.text, null);
    },
  };
}

function matchesSimple(el, sel) {
  if (sel === '*') return true;
  if (sel.startsWith('.')) {
    const cls = (el.attrs.class || '').split(/\s+/).filter(Boolean);
    return cls.includes(sel.slice(1));
  }
  if (sel.startsWith('[') && sel.endsWith(']')) {
    const attr = sel.slice(1, -1);
    return Object.prototype.hasOwnProperty.call(el.attrs, attr);
  }
  return el.tag === sel.toLowerCase();
}

function matchesPart(el, part) {
  const childMatch = part.match(/^(\S+)\s*>\s*(\S+)$/);
  if (childMatch) {
    return (
      el.parent !== null &&
      el.parent.nodeType === 1 &&
      matchesSimple(el.parent, childMatch[1]) &&
      matchesSimple(el, childMatch[2])
    );
  }
  return matchesSimple(el, part);
}

function h(tag, attrs = {}, ...children) {
  const node = {
    nodeType: 1,
    tag: tag.toLowerCase(),
    attrs: { ...(attrs || {}) },
    parent: null,
    children: [],
    get textContent() {
      return this.children.map((c) => c.textContent).join('');
    },
    prepend(child) {
      const n = typeof child === 'string' ? makeText(child, this) : child;
      n.parent = this;
      this.children.unshift(n);
    },
    append(child) {
      const n = typeof child === 'string' ? makeText(child, this) : child;
      n.parent = this;
      this.children.push(n);
    },
    remove() {
      if (!this.parent) return;
      const idx = this.parent.children.indexOf(this);
      if (idx !== -1) this.parent.children.splice(idx, 1);
      this.parent = null;
    },
    replaceWith(replacement) {
      if (!this.parent) return;
      const idx = this.parent.children.indexOf(this);
      if (idx === -1) return;
      const n = typeof replacement === 'string' ? makeText(replacement, this.parent) : replacement;
      n.parent = this.parent;
      this.parent.children.splice(idx, 1, n);
      this.parent = null;
    },
    cloneNode(deep) {
      const copy = h(this.tag, this.attrs);
      if (deep) {
        for (const c of this.children) {
          copy.append(c.cloneNode(true));
        }
      }
      return copy;
    },
    querySelectorAll(selector) {
      const parts = selector.split(',').map((s) => s.trim()).filter(Boolean);
      const out = [];
      const walk = (parent) => {
        for (const c of parent.children) {
          if (c.nodeType === 1) {
            if (parts.some((p) => matchesPart(c, p))) out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    },
  };
  for (const c of children) {
    if (c !== null && c !== undefined) node.append(c);
  }
  return node;
}

test('separates zero-whitespace stacked spans inside .flex-col (Cell.dateStacked) and drops inner [popover]', () => {
  const box = h(
    'div',
    { class: 'truncate' },
    h(
      'span',
      { class: 'inline-flex flex-col leading-tight tabular-nums' },
      h('span', {}, '12-08'),
      h('span', { class: 'text-xs text-ink-muted' }, 'today')
    ),
    h('div', { class: 'hidden', popover: 'auto' }, 'Tuesday 2026-12-08 09:00 UTC')
  );
  assert.equal(ctx.clipText(box), '12-08 today');
  // Original DOM node is untouched because clipText clones before mutating.
  assert.equal(box.children.length, 2);
});

test('separates direct children when the clip box itself carries .flex-col', () => {
  const box = h('div', { class: 'truncate flex-col' }, h('span', {}, 'Line 1'), h('span', {}, 'Line 2'));
  assert.equal(ctx.clipText(box), 'Line 1 Line 2');
});

test('separates zero-whitespace stacked spans carrying .block', () => {
  const box = h(
    'div',
    { class: 'truncate' },
    h('span', { class: 'block text-sm' }, '12-08'),
    h('span', { class: 'block text-xs' }, 'today')
  );
  assert.equal(ctx.clipText(box), '12-08 today');
});

test('separates dt, dd, and blockquote elements without inter-tag whitespace', () => {
  const box = h(
    'div',
    {},
    h('dl', {}, h('dt', {}, 'Status'), h('dd', {}, 'Active')),
    h('blockquote', {}, 'Quoted'),
    h('span', {}, 'Tail')
  );
  assert.equal(ctx.clipText(box), 'Status Active Quoted Tail');
});

test('preserves <br/> middle-dot separator, strips .sr-only/.hidden, keeps adjacent inline spans intact, and caps at 400 chars', () => {
  const brBox = h('div', {}, h('a', {}, 'Topic A'), h('br'), h('a', {}, 'Forum B'), h('span', { class: 'sr-only' }, 'secret'));
  assert.equal(ctx.clipText(brBox), 'Topic A \u00b7 Forum B');

  const inlineBox = h('div', {}, h('span', {}, 'pre'), h('span', {}, 'fix'));
  assert.equal(ctx.clipText(inlineBox), 'prefix');

  const longBox = h('div', {}, 'word '.repeat(120));
  const capped = ctx.clipText(longBox);
  assert.ok(capped.length <= 401 && capped.endsWith('\u2026'));
});

test('separates inline nodes immediately preceding zero-whitespace blocks (.block, div, blockquote, dl/dt/dd)', () => {
  const inlineBeforeBlockSpan = h(
    'div',
    { class: 'truncate' },
    h('span', {}, '12-08'),
    h('span', { class: 'block text-xs' }, 'today')
  );
  assert.equal(ctx.clipText(inlineBeforeBlockSpan), '12-08 today');

  const linkBeforeBlockSpan = h(
    'div',
    { class: 'truncate' },
    h('a', { href: '#1' }, '12-08'),
    h('span', { class: 'block text-xs' }, 'today')
  );
  assert.equal(ctx.clipText(linkBeforeBlockSpan), '12-08 today');

  const inlineBeforeDiv = h(
    'div',
    { class: 'truncate' },
    h('a', { href: '#2' }, 'Title'),
    h('div', {}, 'Subtitle')
  );
  assert.equal(ctx.clipText(inlineBeforeDiv), 'Title Subtitle');

  const spanBeforeDiv = h(
    'div',
    { class: 'truncate' },
    h('span', {}, 'Lead'),
    h('div', {}, 'Body')
  );
  assert.equal(ctx.clipText(spanBeforeDiv), 'Lead Body');

  const inlineBeforeBlockquote = h(
    'div',
    { class: 'truncate' },
    h('span', {}, 'Note'),
    h('blockquote', {}, 'Quoted')
  );
  assert.equal(ctx.clipText(inlineBeforeBlockquote), 'Note Quoted');

  const linkBeforeBlockquote = h(
    'div',
    { class: 'truncate' },
    h('a', { href: '#3' }, 'Source'),
    h('blockquote', {}, 'Excerpt')
  );
  assert.equal(ctx.clipText(linkBeforeBlockquote), 'Source Excerpt');

  const inlineBeforeDl = h(
    'div',
    { class: 'truncate' },
    h('a', { href: '#4' }, 'Meta'),
    h('dl', {}, h('dt', {}, 'Status'), h('dd', {}, 'Active'))
  );
  assert.equal(ctx.clipText(inlineBeforeDl), 'Meta Status Active');

  const spanBeforeDl = h(
    'div',
    { class: 'truncate' },
    h('span', {}, 'Info'),
    h('dl', {}, h('dt', {}, 'Key'), h('dd', {}, 'Val'))
  );
  assert.equal(ctx.clipText(spanBeforeDl), 'Info Key Val');

  // Block-only and inline-inside-block cases trim cleanly without breaking inline-only spans.
  const onlyBlocks = h('div', {}, h('div', {}, 'First'), h('div', {}, 'Second'));
  assert.equal(ctx.clipText(onlyBlocks), 'First Second');

  const inlineInsideBlock = h('div', {}, h('div', {}, h('span', {}, 'pre'), h('span', {}, 'fix')));
  assert.equal(ctx.clipText(inlineInsideBlock), 'prefix');
});

test('clipText block-separator selector covers every leaf block in oconeco/table.html collapsed one-line rule', () => {
  const css = fs.readFileSync(path.resolve(path.dirname(tableTplPath), '../../static/oconeco/css/table-rows.css'), 'utf8');
  const tplMatch = css.match(/tr:not\(\[data-expanded=true\]\) \.oc-row-clip :is\(([^)]+)\)/);
  assert.ok(tplMatch, 'collapsed :is(...) selector not found in css/table-rows.css');
  const tplItems = tplMatch[1]
    .split(',')
    .map((s) => s.trim().replace(/_/g, ' ').replace(/\s*>\s*/g, ' > '))
    .filter((s) => !['ul', 'ol', 'dl'].includes(s));

  const jsMatch = m[1].match(
    /querySelectorAll\('([^']+)'\)\.forEach\(function \(el\) \{\s*el\.prepend\(' '\);\s*el\.append\(' '\);\s*\}\)/
  );
  assert.ok(jsMatch, 'block-separator querySelectorAll with prepend+append not found in clipText()');
  const jsItems = jsMatch[1].split(',').map((s) => s.trim().replace(/\s*>\s*/g, ' > '));

  assert.deepEqual(jsItems, tplItems);
});
