// Run with: node --test tests/js/load-once-guard.test.js
// Every oconeco/js script that installs a document/window-level listener must refuse to run twice
// (oconeco-ui#335, same bug class as #318): fand-app re-runs scripts inside a swapped <main>, and a
// second run would stack a second set of global listeners. A guard is an early
// `if (<global>.<flag>) return;` where the flag is a window/global property.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const GLOBAL_LISTENER = /\b(?:document|window|global|document\.body|document\.documentElement)\.addEventListener\(/;
const GUARD = /if\s*\(\s*(?:!\s*)?\(?\s*(?:window|global)\.[A-Za-z_$][\w$]*[^)]*\)\s*(?:\{\s*)?return\b/;

test('every script with a global listener has a load-once guard', () => {
  const missing = [];
  const checked = [];
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) {
    const src = fs.readFileSync(path.join(dir, name), 'utf8');
    if (!GLOBAL_LISTENER.test(src) && !/document\.body\.addEventListener\(/.test(src)) continue;
    checked.push(name);
    if (!GUARD.test(src)) missing.push(name);
  }
  assert.ok(checked.length >= 15, 'expected to scan the lib scripts, scanned: ' + checked.join(', '));
  assert.deepEqual(missing, [], 'scripts with global listeners but no load-once guard: ' + missing.join(', '));
});

test('the eight scripts named in oconeco-ui#335 are guarded', () => {
  for (const n of ['keymap', 'command-palette', 'busy-dialog', 'click-feedback', 'toast', 'undo-toast', 'job-toast', 'working']) {
    const src = fs.readFileSync(path.join(dir, n + '.js'), 'utf8');
    assert.match(src, GUARD, n + '.js lacks a load-once guard');
  }
});
