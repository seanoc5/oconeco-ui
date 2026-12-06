#!/usr/bin/env node
// Template lint (oconeco-ui#160): whitespace-pre* on an element that contains child tags.
//
// Why: the browser renders the template's own newlines and indentation inside such an element,
// so every row grows tall with the value floating mid-box (corpusminder item detail, a <dd
// class="whitespace-pre-wrap"> wrapping <a>/<code>/<span>). Put pre-wrap on the leaf element
// that holds the text, never on a container.
//
// Usage: node check.mjs <dir-or-file>...      (exit 0 clean, 1 violations, 2 usage error)
// Opt-out on the element: data-allow-pre-children="<reason>" (the reason is required).
// <pre> is exempt.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, parseFragment } from 'parse5';

const PRE_CLASS = /^!?(?:[\w-]+:)*whitespace-pre(?:-wrap|-line)?$/;
// Also catches th:class / th:classappend expressions, where the token sits inside a string.
const PRE_CLASS_IN_EXPR = /(?:^|[\s'"(,?:])(?:[\w-]+:)*whitespace-pre(?:-wrap|-line)?(?=$|[\s'")},?:])/;
const PRE_STYLE = /white-space\s*:\s*pre/i;
const OPT_OUT = 'data-allow-pre-children';

export function* walk(path) {
  if (statSync(path).isFile()) { yield path; return; }
  for (const name of readdirSync(path).sort()) {
    const p = join(path, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.html?$/i.test(name)) yield p;
  }
}

function attrs(node) {
  const m = {};
  for (const a of node.attrs || []) m[a.name] = a.value;
  return m;
}

function preSource(a) {
  for (const k of ['class']) {
    if (a[k] && a[k].split(/\s+/).some((t) => PRE_CLASS.test(t))) return `class="${a[k]}"`;
  }
  for (const k of ['th:class', 'th:classappend', 'th:attrappend', 'th:attr']) {
    if (a[k] && PRE_CLASS_IN_EXPR.test(a[k])) return `${k}="${a[k]}"`;
  }
  for (const k of ['style', 'th:style', 'th:styleappend']) {
    if (a[k] && PRE_STYLE.test(a[k])) return `${k}="${a[k]}"`;
  }
  return null;
}

export function lintSource(src, file = '<input>') {
  const opts = { sourceCodeLocationInfo: true };
  // A template fragment may start with <tr>/<td>/<option>; a <template> context keeps them.
  const doc = /<(?:!doctype|html)[\s>]/i.test(src)
    ? parse(src, opts)
    : parseFragment({ nodeName: 'template', tagName: 'template', attrs: [], namespaceURI: 'http://www.w3.org/1999/xhtml', childNodes: [] }, src, opts);
  const out = [];
  const visit = (node) => {
    if (node.tagName && node.tagName !== 'pre') {
      const a = attrs(node);
      const why = preSource(a);
      const kids = (node.childNodes || []).some((c) => c.tagName);
      if (why && kids) {
        if (OPT_OUT in a && a[OPT_OUT].trim()) { /* allowed, reason given */ }
        else {
          const line = node.sourceCodeLocation?.startLine ?? 0;
          const need = OPT_OUT in a ? ` (${OPT_OUT} needs a reason)` : '';
          out.push(`${file}:${line}: <${node.tagName} ${why}> has whitespace-pre* and child tags; move it to the text element${need}`);
        }
      }
    }
    for (const c of node.childNodes || []) visit(c);
    if (node.content) visit(node.content); // <template> contents
  };
  visit(doc);
  return out;
}

export function lintPaths(paths) {
  const out = [];
  let files = 0;
  for (const root of paths) {
    for (const f of walk(root)) {
      files++;
      out.push(...lintSource(readFileSync(f, 'utf8'), relative(process.cwd(), f) || f));
    }
  }
  return { violations: out, files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.error('usage: node check.mjs <template-dir-or-file>...');
    process.exit(2);
  }
  const { violations, files } = lintPaths(args);
  for (const v of violations) console.log(v);
  console.error(`template lint: ${files} file(s), ${violations.length} violation(s)`);
  process.exit(violations.length ? 1 : 0);
}
