// Run with: node --test tests/js/load-once-guard.test.js
// Every oconeco/js script that installs a document/window-level listener must refuse to run twice
// (oconeco-ui#335, same bug class as #318): fand-app re-runs scripts inside a swapped <main>, and a
// second run would stack a second set of global listeners. A guard is an early
// `if (window.__oc<Name>Loaded) return;` followed by `window.__oc<Name>Loaded = true;`: the real load-once flag,
// the same name in both. Any other negated check (`if (!window.toast) return;`) is not a guard. A script that
// predates the convention may be listed in OLDER_GUARDS by file name, with the flag it uses.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const GLOBAL_LISTENER = /\b(?:document|window|global|document\.body|document\.documentElement)\.addEventListener\(/;
const FLAG = '__oc[A-Za-z]*Loaded';
// Guards written before the __oc*Loaded convention, allowed by file name with the flag each one really uses.
// An older guard still has to return early on its flag AND the file has to assign that flag somewhere
// (cloud.js sets its flag by publishing its API object at the end of the file).
const OLDER_GUARDS = {
  'bulk-select-kit.js': '__bulkSelectKitDelegated',
  'cloud.js': 'OconecoCloud',
  'column-chooser.js': '__columnChooserWired',
  'display-mode.js': '__ocDisplayModeDelegated',
  'filters.js': 'oconecoFiltersLoaded',
  'frame.js': 'oconecoFrameLoaded',
  'dirty-guard.js': 'dirtyGuard',
  'form-validate.js': 'formValidate',
  'header-pin.js': '__ocHeaderPinDelegated',
  'htmx-resilience.js': '__oconecoHtmxResilienceLoaded', // flag name held in a constant: global[LOAD_GUARD]
  'panel.js': 'oconecoPanelLoaded',
  'row-detail-toggle.js': '__rowDetailToggleDelegated',
  'save-status.js': 'saveStatus',
  'split.js': 'oconecoSplitLoaded',
  'table-search.js': 'oconecoTableSearchLoaded',
  'view-mode.js': 'oconecoViewModeLoaded',
};

// Source of a regex matching how `src` reaches the flag `flag` on window/global: `global.flag`, or
// `global[NAME]` where `var|let|const NAME = 'flag'` holds the flag name (htmx-resilience.js does this).
function flagRef(flag, src) {
  const alts = ['(?:window|global)\\.' + flag + '\\b'];
  const decl = new RegExp('\\b(?:var|let|const)\\s+([A-Za-z_$][\\w$]*)\\s*=\\s*[\'"]' + flag + '[\'"]', 'g');
  let m;
  while ((m = decl.exec(src))) alts.push('(?:window|global)\\[\\s*' + m[1].replace(/\$/g, '\\$') + '\\s*\\]');
  return '(?:' + alts.join('|') + ')';
}

// True when `src` returns early on a load-once flag (it may also test the instance it keeps, as toast.js does)
// and sets that same flag.
function hasGuard(name, src) {
  const older = OLDER_GUARDS[name];
  const flag = older || FLAG;
  if (older) {
    const ref = flagRef(flag, src);
    const olderCheck = '\\bif\\s*\\(\\s*' + ref + '[^)\\n]*\\)\\s*(?:\\{\\s*)?return\\b';
    return new RegExp(olderCheck).test(src) && new RegExp(ref + '\\s*=[^=]').test(src);
  }
  const check = '\\bif\\s*\\(\\s*(?:window|global)\\.(' + flag + ')\\b[^)\\n]*\\)\\s*(?:\\{\\s*)?return\\b';
  return new RegExp(check + '[^\\n]*\\n(?:[^\\n]*\\n){0,2}?\\s*(?:window|global)\\.\\1\\s*=\\s*true').test(src);
}

test('every script with a global listener has a load-once guard', () => {
  const missing = [];
  const checked = [];
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) {
    const src = fs.readFileSync(path.join(dir, name), 'utf8');
    if (!GLOBAL_LISTENER.test(src) && !/document\.body\.addEventListener\(/.test(src)) continue;
    checked.push(name);
    if (!hasGuard(name, src)) missing.push(name);
  }
  assert.ok(checked.length >= 15, 'expected to scan the lib scripts, scanned: ' + checked.join(', '));
  assert.deepEqual(missing, [], 'scripts with global listeners but no load-once guard: ' + missing.join(', '));
});

test('the eight scripts named in oconeco-ui#335 are guarded', () => {
  for (const n of ['keymap', 'command-palette', 'busy-dialog', 'click-feedback', 'toast', 'undo-toast', 'job-toast', 'working']) {
    const src = fs.readFileSync(path.join(dir, n + '.js'), 'utf8');
    assert.ok(hasGuard(n + '.js', src), n + '.js lacks a load-once guard');
  }
});

test('the guard check rejects look-alikes and accepts the real flag', () => {
  const real = "if (window.__ocJobToastLoaded) return;\n    window.__ocJobToastLoaded = true;";
  assert.ok(hasGuard('x.js', real));
  assert.ok(hasGuard('x.js', "if (global.__ocoWorkingLoaded) { return; }\n    global.__ocoWorkingLoaded = true;"));
  // a negated check inside a listener is not a load-once guard
  assert.ok(!hasGuard('x.js', "document.body.addEventListener('job-finished', function (e) {\n if (!window.toast) return;\n x(); });"));
  // the check without ever setting the flag guards nothing
  assert.ok(!hasGuard('x.js', "if (window.__ocJobToastLoaded) return;\n    run();"));
  // a differently named flag is not accepted
  assert.ok(!hasGuard('x.js', "if (window.somethingElse) return;\n    window.somethingElse = true;"));
});

test('an older guard may keep its flag name in a constant; a listed file absent from this branch is not an error', () => {
  const constForm = "var LOAD_GUARD = '__oconecoHtmxResilienceLoaded';\n if (global[LOAD_GUARD]) {\n return;\n }\n global[LOAD_GUARD] = true;";
  assert.ok(hasGuard('htmx-resilience.js', constForm));
  assert.ok(!hasGuard('htmx-resilience.js', "var LOAD_GUARD = '__oconecoHtmxResilienceLoaded';\n run();"));
  assert.ok(hasGuard('save-status.js', "if (global.saveStatus) return;\n global.saveStatus = { set: set };"));
  assert.ok(!hasGuard('save-status.js', "if (global.saveStatus) return;\n run();"));
  // the scan only reads files that exist, so OLDER_GUARDS entries for scripts that other PRs add never fail it
  const present = new Set(fs.readdirSync(dir));
  const absent = Object.keys(OLDER_GUARDS).filter((n) => !present.has(n));
  assert.ok(absent.every((n) => typeof OLDER_GUARDS[n] === 'string'));
});
