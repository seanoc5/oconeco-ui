// Unit & git-diff ratchet tests for tests/templates/check.mjs (oconeco-ui#265, C8):
//   - all 5 addendum AST/JS rules (6 rule IDs): no-title-attr, no-thyme-if-replace-combo,
//     a11y-button-name, no-interactive-in-tooltip, no-native-confirm, no-literal-colour;
//   - inline `<!-- ui-lint-ignore: <rule> <reason> -->` and JS `// ui-lint-ignore:` markers;
//   - `--allowlist <file>` (path globs and per-rule allowlist entries);
//   - `--base <git-ref>` diff-scoped ratcheting (catches newly added lines, ignores untouched
//     legacy violations, handles untracked files, multi-line tags, and `--files`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintSourceEntries, LITERAL_COLOUR_RE, parseUnifiedDiff } from './check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const checkScript = join(here, 'check.mjs');
const repoRoot = join(here, '..', '..');

function runCheck(args, cwd = here) {
  return spawnSync(process.execPath, [checkScript, ...args], { encoding: 'utf8', cwd });
}

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'oc-ui-ratchet-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function git(dir, args) {
  return execFileSync('git', args, {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
}

test('no-title-attr: flags title=/th:title=/th:attr title= while sparing <title>, <abbr>, and data-title', () => {
  const html = `<!DOCTYPE html>
<html>
  <head><title>Page Title</title></head>
  <body>
    <abbr title="Universal Unique Identifier">UUID</abbr>
    <abbr th:title="\${full}">ID</abbr>
    <svg><title>Icon title</title><path d="M0 0"/></svg>
    <div data-title="ok" th:attr="data-title=\${x}">ok</div>
    <span title="Bad native tooltip">Hover</span>
    <button type="button" th:title="\${row.tip}">Open</button>
    <a th:attr="title=\${x},data-id=\${y}" href="/x">Link</a>
  </body>
</html>`;
  const hits = lintSourceEntries(html, 'sample.html').filter((v) => v.rule === 'no-title-attr');
  assert.deepEqual(
    hits.map((h) => h.line),
    [9, 10, 11],
  );
  assert.match(hits[0].message, /hover-card/);
});

test('no-thyme-if-replace-combo: flags th:if/th:unless + th:replace on same tag, allows split or th:insert', () => {
  const html = `
<th:block th:if="\${meta != null}">
  <div th:replace="~{oconeco/hover-card :: card(\${meta})}"></div>
</th:block>
<th:block th:if="\${empty}" th:insert="~{oconeco/empty :: empty('None', null, null, null, null, null)}"></th:block>
<th:block th:if="\${meta != null}" th:replace="~{oconeco/hover-card :: card(\${meta})}"></th:block>
<div
  th:unless="\${hidden}"
  th:replace="~{frag :: body}"></div>
`;
  const hits = lintSourceEntries(html, 'sample.html').filter((v) => v.rule === 'no-thyme-if-replace-combo');
  assert.deepEqual(
    hits.map((h) => h.line),
    [6, 7],
  );
  assert.equal(hits[1].spanStart, 7);
  assert.equal(hits[1].spanEnd, 9);
});

test('a11y-button-name: catches unnamed icon buttons and accepts text, aria-label, labelledby, sr-only, th:text', () => {
  const html = `
<button type="button">Save</button>
<button type="button" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M0 0"/></svg></button>
<button type="button" th:aria-label="\${label}"><svg viewBox="0 0 24 24"/></svg></button>
<button type="button" aria-labelledby="hdr-1"><svg viewBox="0 0 24 24"/></svg></button>
<button type="button" th:attr="aria-label='Delete ' + \${name}">&times;</button>
<button type="button"><svg aria-hidden="true"></svg><span class="sr-only">Delete</span></button>
<button type="button" th:text="\${btnLabel}"></button>
<button type="button"><svg><title>Expand row</title></svg></button>
<button type="button" th:replace="~{oconeco/button :: primary('Go')}"></button>
<button type="button"><svg viewBox="0 0 24 24"><path d="M6 18L18 6"/></svg></button>
<button type="button">&times;</button>
<button type="button" aria-label=""><svg viewBox="0 0 24 24"></svg></button>
<button type="button"><span aria-hidden="true">Close</span></button>
`;
  const hits = lintSourceEntries(html, 'sample.html').filter((v) => v.rule === 'a11y-button-name');
  assert.deepEqual(
    hits.map((h) => h.line),
    [11, 12, 13, 14],
  );
});

test('no-interactive-in-tooltip: catches links/buttons/inputs inside role="tooltip", allows role="group"', () => {
  const html = `
<div popover="auto" role="tooltip">
  <p>Plain <strong>formatted</strong> help with <kbd>i</kbd>.</p>
  <input type="hidden" name="x" value="1">
</div>
<div popover="auto" role="group" aria-label="Details">
  <a href="/docs">More</a>
  <button type="button">Copy</button>
</div>
<div popover="auto" role="tooltip">
  <p>Panel help</p>
  <a th:href="\${help.moreHref}">More</a>
  <button type="button">Copy</button>
</div>
`;
  const hits = lintSourceEntries(html, 'sample.html').filter((v) => v.rule === 'no-interactive-in-tooltip');
  assert.deepEqual(
    hits.map((h) => h.line),
    [12, 13],
  );
  assert.match(hits[0].message, /role="group"/);
});

test('no-native-confirm: catches hx-confirm, inline handlers, <script>, and .js confirm/alert', () => {
  const html = `
<button type="button" hx-delete="/x" hx-confirm="Delete?">Delete</button>
<button type="button" data-hx-confirm="Sure?">Remove</button>
<button type="button" th:hx-confirm="\${msg}">Purge</button>
<button type="button" th:attr="hx-confirm='Really?'">Drop</button>
<button type="button" onclick="return confirm('Delete?')">Old delete</button>
<button type="button" onclick="window.alert('Done')">Notify</button>
<button type="button" onclick="dialog.confirm('Safe custom dialog')">Custom</button>
<script>
  // window.confirm('commented out is fine');
  window.confirm('Inline script confirm');
  window.alert('Inline script alert');
</script>
`;
  const htmlHits = lintSourceEntries(html, 'sample.html').filter((v) => v.rule === 'no-native-confirm');
  assert.deepEqual(
    htmlHits.map((h) => h.line),
    [2, 3, 4, 5, 6, 7, 11, 12],
  );

  const js = `
// window.confirm('ignored comment');
/* window.alert('ignored block comment'); */
const ok = dialog.confirm('ok');
if (window.confirm('really?')) {
  window.alert('done');
}
el.setAttribute('hx-confirm', 'Are you sure?');
`;
  const jsHits = lintSourceEntries(js, 'app.js').filter((v) => v.rule === 'no-native-confirm');
  assert.deepEqual(
    jsHits.map((h) => h.line),
    [5, 6, 8],
  );
});

test('no-native-confirm: catches bare confirm()/alert() in .js and inline <script> while sparing methods, definitions, comments, and strings', () => {
  const html = `<script>
  // confirm('commented out')
  /* alert('block comment') */
  const s1 = "confirm('in double quotes')";
  const s2 = 'alert("in single quotes")';
  const s3 = \`template confirm('nope') alert('nope')\`;
  dialog.confirm('custom dialog');
  toast.alert('custom toast');
  function confirm(msg) { return msg; }
  const helper = { confirm(msg) { return true; }, alert(msg) { return msg; } };
  class Modal { confirm(msg) { return true; } async alert(msg) { return msg; } }
  // ui-lint-ignore: no-native-confirm local helper shadowed in script
  confirm('allowed via ignore');
  if (confirm('Delete?')) go();
  alert('Saved');
  const t = \`status=\${confirm('Template expr')}\`;
</script>`;
  const htmlHits = lintSourceEntries(html, 'inline.html').filter((v) => v.rule === 'no-native-confirm');
  assert.deepEqual(
    htmlHits.map((h) => h.line),
    [14, 15, 16],
  );

  const js = `// confirm('line comment'); alert('line comment');
/* confirm('block comment');
   alert('block comment'); */
const str1 = "confirm('double') window.alert('double')";
const str2 = 'alert("single")';
const str3 = \`template text confirm('nope') alert('nope')\`;
const re = /confirm\\(|alert\\(/;
dialog.confirm('method call');
toast?.alert('optional method call');
dialog
  .confirm('multiline method call');
this.alert('this method');
foo.window.confirm('nested property named window');
function confirm(msg) { return msg; }
async function alert(msg) { return msg; }
function* confirm(msg) { yield msg; }
const namedExpr = function alert(msg) { return msg; };
const api = {
  confirm(msg) { return true; },
  async alert(msg) { return msg; },
  *confirm(msg) { yield msg; },
  get alert() { return null; },
  set confirm(v) {},
};
class Dialog {
  confirm(msg, opts = { ok: 'Yes' }) { return opts; }
  static alert(msg) { return msg; }
  async confirm(msg) { return true; }
  #alert(msg) { return msg; }
  confirm(msg)
  {
    return msg;
  }
}
// ui-lint-ignore: no-native-confirm file-local confirm helper
confirm('documented local helper');
if (confirm('Delete?')) go();
alert('Done');
confirm?.('Optional call');
const ok = cond ? confirm('a') : alert('b');
const templ = \`val=\${alert('Inside template')}\`;
const obj = { ok: confirm('Property value') };
window.confirm('Qualified');
globalThis.alert('Global');
self.confirm('Self');
`;
  const jsHits = lintSourceEntries(js, 'bare.js').filter((v) => v.rule === 'no-native-confirm');
  assert.deepEqual(
    jsHits.map((h) => h.line),
    [37, 38, 39, 40, 40, 41, 42, 43, 44, 45],
  );
});

test('no-literal-colour: matches NoLiteralPaletteClassesTest.kt parity in HTML and JS, plus dark:* in class attrs', () => {
  for (const bad of [
    'bg-green-600',
    'hover:bg-gray-50',
    'text-white',
    'bg-white',
    'border-red-700',
    'dark:bg-slate-900',
    'bg-white/20',
    'border-t-gray-200',
    'ring-offset-white',
    '!bg-indigo-600',
  ]) {
    LITERAL_COLOUR_RE.lastIndex = 0;
    assert.ok(LITERAL_COLOUR_RE.test(`class="x ${bad} y"`), `should flag ${bad}`);
  }

  for (const ok of [
    'bg-surface',
    'text-ink-muted',
    'bg-black/40',
    'border-line',
    'bg-ok-soft',
    'text-accent-ink',
    'hover:bg-ink/10',
  ]) {
    LITERAL_COLOUR_RE.lastIndex = 0;
    assert.ok(!LITERAL_COLOUR_RE.test(`class="x ${ok} y"`), `should allow ${ok}`);
  }

  const html = `
<div class="bg-surface text-ink border-line bg-black/40" data-slug="bg-white-paper">
  <p>Never use bg-white or text-gray-700 in templates.</p>
  <span class="bg-white text-gray-700">Bad literal</span>
  <span th:classappend="\${on} ? 'bg-indigo-600' : 'bg-surface'">Expr</span>
  <span class="dark:bg-surface">Dark variant</span>
  <span class="dark:bg-slate-900">Dark literal (reported once)</span>
</div>
`;
  const htmlHits = lintSourceEntries(html, 'sample.html').filter((v) => v.rule === 'no-literal-colour');
  assert.deepEqual(
    htmlHits.map((h) => h.line),
    [4, 4, 5, 6, 7],
  );

  const js = `
// Previously used bg-white and text-gray-500
const url = 'https://example.com/bg-surface';
const scrim = 'fixed inset-0 bg-black/40';
el.className = 'bg-surface text-red-700';
`;
  const jsHits = lintSourceEntries(js, 'widget.js').filter((v) => v.rule === 'no-literal-colour');
  assert.deepEqual(
    jsHits.map((h) => h.line),
    [5],
  );
});

test('inline ui-lint-ignore markers honor reasoned ignores and reject empty reasons', () => {
  const html = `
<!-- ui-lint-ignore: no-title-attr iframe requires native title for screen readers -->
<iframe title="Preview" src="/preview"></iframe>
<span title="Same-line opt-out">x</span> <!-- ui-lint-ignore: no-title-attr legacy print fallback -->
<!-- ui-lint-ignore: no-title-attr -->
<span title="Missing reason">y</span>
<!-- ui-lint-ignore: no-title-attr, no-literal-colour third-party embed -->
<div
  class="bg-white"
  title="Multi-line element">embed</div>
`;
  const hits = lintSourceEntries(html, 'sample.html');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].line, 6);
  assert.equal(hits[0].rule, 'no-title-attr');
  assert.match(hits[0].message, /ui-lint-ignore needs a reason/);

  const js = `
const a = 'bg-white'; // ui-lint-ignore: no-literal-colour canvas export backdrop
// ui-lint-ignore: no-native-confirm
window.alert('missing reason');
`;
  const jsHits = lintSourceEntries(js, 'sample.js');
  assert.equal(jsHits.length, 1);
  assert.equal(jsHits[0].line, 4);
  assert.match(jsHits[0].message, /ui-lint-ignore needs a reason/);
});

test('--allowlist supports full-path globs and per-rule entries', () => {
  withTempDir((dir) => {
    mkdirSync(join(dir, 'templates', 'legacy'), { recursive: true });
    writeFileSync(join(dir, 'templates', 'legacy', 'old.html'), '<span title="old" class="bg-white">old</span>\n');
    writeFileSync(
      join(dir, 'templates', 'partial.html'),
      '<span class="bg-white">literal</span>\n<span title="tip">tip</span>\n',
    );
    writeFileSync(
      join(dir, 'allowlist.txt'),
      [
        '# Legacy directory skipped entirely',
        'templates/legacy/**',
        '# Partial file allows literal colour only',
        'templates/partial.html:no-literal-colour',
      ].join('\n'),
    );

    const r = runCheck(['--allowlist', 'allowlist.txt', 'templates'], dir);
    assert.equal(r.status, 1);
    const lines = r.stdout.trim().split('\n');
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^templates\/partial\.html:2: \[no-title-attr\]/);
  });
});

test('--base diff-scoped ratchet catches added violations and ignores untouched legacy lines', () => {
  withTempDir((dir) => {
    git(dir, ['init', '-b', 'main']);
    mkdirSync(join(dir, 'templates'), { recursive: true });
    mkdirSync(join(dir, 'js'), { recursive: true });

    const legacyHtml = [
      '<section>',
      '  <span title="Legacy title">old</span>',
      '  <th:block th:if="${a}" th:replace="~{frag :: x}"></th:block>',
      '  <button type="button"><svg></svg></button>',
      '  <div role="tooltip"><a href="/old">Old link</a></div>',
      '  <button type="button" hx-confirm="Old?">Old delete</button>',
      '  <div class="bg-white text-gray-700">Old card</div>',
      '  <p>Clean line</p>',
      '</section>',
      '',
    ].join('\n');
    writeFileSync(join(dir, 'templates', 'page.html'), legacyHtml);
    writeFileSync(join(dir, 'js', 'legacy.js'), "if (window.confirm('legacy')) {}\n");

    git(dir, ['add', '.']);
    git(dir, ['commit', '-m', 'base with legacy debt']);

    // 1. Touching only a clean line in a legacy-debt file passes `--base main`
    writeFileSync(join(dir, 'templates', 'page.html'), legacyHtml.replace('<p>Clean line</p>', '<p class="text-ink">Updated clean line</p>'));
    const cleanRun = runCheck(['--base', 'main', 'templates', 'js'], dir);
    assert.equal(cleanRun.status, 0, cleanRun.stdout + cleanRun.stderr);
    assert.equal(cleanRun.stdout, '');

    // 2. Adding new violations on new lines fails ONLY on those new lines
    const withNewViolations = legacyHtml.replace(
      '</section>',
      [
        '  <span title="New title">new</span>',
        '  <div class="text-red-700">new colour</div>',
        '  <!-- ui-lint-ignore: no-title-attr documented exception -->',
        '  <iframe title="Allowed iframe" src="/f"></iframe>',
        '</section>',
      ].join('\n'),
    );
    writeFileSync(join(dir, 'templates', 'page.html'), withNewViolations);
    writeFileSync(
      join(dir, 'js', 'legacy.js'),
      "if (window.confirm('legacy')) {}\nwindow.alert('new alert');\n",
    );

    const failRun = runCheck(['--base', 'main', '--files', 'templates', 'js'], dir);
    assert.equal(failRun.status, 1);
    const lines = failRun.stdout.trim().split('\n');
    assert.equal(lines.length, 3, failRun.stdout);
    assert.match(lines[0], /^js\/legacy\.js:2: \[no-native-confirm\]/);
    assert.match(lines[1], /^templates\/page\.html:9: \[no-title-attr\]/);
    assert.match(lines[2], /^templates\/page\.html:10: \[no-literal-colour\]/);

    // 3. Untracked new template file is also caught in --base mode
    writeFileSync(join(dir, 'templates', 'brand-new.html'), '<button type="button"><svg></svg></button>\n');
    const untrackedRun = runCheck(['--base', 'main', 'templates'], dir);
    assert.equal(untrackedRun.status, 1);
    assert.match(untrackedRun.stdout, /templates\/brand-new\.html:1: \[a11y-button-name\]/);

    // 4. Branch behind main: upstream commits on main are not blamed on the feature branch (merge-base)
    rmSync(join(dir, 'templates', 'brand-new.html'));
    writeFileSync(join(dir, 'templates', 'page.html'), legacyHtml);
    writeFileSync(join(dir, 'js', 'legacy.js'), "if (window.confirm('legacy')) {}\n");
    git(dir, ['checkout', '-q', '-b', 'feature']);
    writeFileSync(join(dir, 'templates', 'clean-feature.html'), '<p class="text-ink">Clean feature</p>\n');
    git(dir, ['add', 'templates/clean-feature.html']);
    git(dir, ['commit', '-m', 'clean feature commit']);

    git(dir, ['checkout', '-q', 'main']);
    writeFileSync(join(dir, 'templates', 'upstream.html'), '<span title="upstream bad">u</span>\n');
    git(dir, ['add', 'templates/upstream.html']);
    git(dir, ['commit', '-m', 'upstream commit after fork']);

    git(dir, ['checkout', '-q', 'feature']);
    const behindRun = runCheck(['--base', 'main', 'templates'], dir);
    assert.equal(behindRun.status, 0, behindRun.stdout + behindRun.stderr);
  });
});

test('--base diff-scoped ratchet ignores user git diff config (noprefix, mnemonicPrefix, external diff, color, interHunkContext)', () => {
  withTempDir((dir) => {
    git(dir, ['init', '-b', 'main']);
    mkdirSync(join(dir, 'templates'), { recursive: true });
    mkdirSync(join(dir, 'js'), { recursive: true });

    const baseHtml = [
      '<section>',
      '  <p>Top line</p>',
      '  <span title="Untouched legacy title">legacy</span>',
      '  <p>Bottom line</p>',
      '</section>',
      '',
    ].join('\n');
    writeFileSync(join(dir, 'templates', 'page.html'), baseHtml);
    writeFileSync(join(dir, 'js', 'app.js'), "const clean = true;\n");

    git(dir, ['add', '.']);
    git(dir, ['commit', '-m', 'base commit']);

    // Edit lines 2 and 4 (surrounding untouched legacy line 3) + add new JS violation
    const editedHtml = [
      '<section>',
      '  <p class="text-ink">Top line edited</p>',
      '  <span title="Untouched legacy title">legacy</span>',
      '  <span title="New violation">new</span>',
      '</section>',
      '',
    ].join('\n');
    writeFileSync(join(dir, 'templates', 'page.html'), editedHtml);
    writeFileSync(join(dir, 'js', 'app.js'), "const clean = true;\nwindow.alert('new');\n");

    const assertDetectsBothNewViolations = (label) => {
      const res = runCheck(['--base', 'main', 'templates', 'js'], dir);
      assert.equal(res.status, 1, `${label}: expected exit 1, got ${res.status}\nstdout=${res.stdout}\nstderr=${res.stderr}`);
      const lines = res.stdout.trim().split('\n');
      assert.deepEqual(
        lines.map((l) => l.split(': ').slice(0, 1)[0]),
        ['js/app.js:2', 'templates/page.html:4'],
        `${label}: unexpected violations:\n${res.stdout}`,
      );
    };

    // 1. diff.noprefix=true
    git(dir, ['config', 'diff.noprefix', 'true']);
    assertDetectsBothNewViolations('diff.noprefix=true');
    git(dir, ['config', '--unset', 'diff.noprefix']);

    // 2. diff.mnemonicPrefix=true
    git(dir, ['config', 'diff.mnemonicPrefix', 'true']);
    assertDetectsBothNewViolations('diff.mnemonicPrefix=true');
    git(dir, ['config', '--unset', 'diff.mnemonicPrefix']);

    // 3. diff.external + color.diff + color.ui + diff.interHunkContext + diff.relative
    git(dir, ['config', 'diff.external', 'false']);
    git(dir, ['config', 'color.diff', 'always']);
    git(dir, ['config', 'color.ui', 'always']);
    git(dir, ['config', 'diff.interHunkContext', '20']);
    git(dir, ['config', 'diff.relative', 'true']);
    assertDetectsBothNewViolations('external+color+interHunkContext+relative');
  });
});

test('CLI flags --list-rules, --rules, --exclude-rules, and unknown rule handling', () => {
  const list = runCheck(['--list-rules']);
  assert.equal(list.status, 0);
  for (const id of [
    'whitespace-pre-children',
    'no-title-attr',
    'no-thyme-if-replace-combo',
    'a11y-button-name',
    'no-interactive-in-tooltip',
    'no-native-confirm',
    'no-literal-colour',
  ]) {
    assert.match(list.stdout, new RegExp(`^${id}\\t`, 'm'));
  }

  const badRule = runCheck(['--rules', 'nonexistent', 'fixtures/good.html']);
  assert.equal(badRule.status, 2);
});

test('oconeco-ui-lib JS and templates pass all rules cleanly', () => {
  const jsRes = runCheck(['oconeco-ui-lib/src/main/resources/static/oconeco/js'], repoRoot);
  assert.equal(jsRes.status, 0, jsRes.stdout + jsRes.stderr);

  const tplRes = runCheck(['oconeco-ui-lib/src/main/resources/templates'], repoRoot);
  assert.equal(tplRes.status, 0, tplRes.stdout + tplRes.stderr);
});

// --- #367: violations created by deletions, a changed parent, or missed confirm() forms ---

function ratchetCase(base, edited, extraFiles = {}) {
  return withTempDir((dir) => {
    git(dir, ['init', '-b', 'main']);
    mkdirSync(join(dir, 'templates'), { recursive: true });
    writeFileSync(join(dir, 'templates', 'page.html'), base);
    for (const [name, body] of Object.entries(extraFiles)) writeFileSync(join(dir, name), body);
    git(dir, ['add', '.']);
    git(dir, ['commit', '-m', 'base']);
    writeFileSync(join(dir, 'templates', 'page.html'), edited);
    return runCheck(['--base', 'main', 'templates'], dir);
  });
}

test('--base catches a button whose text/aria-label line was deleted (deletion-only hunk)', () => {
  const baseWithLabelLine = ['<button type="button"', '  aria-label="Close"', '  >', '  <svg></svg>', '</button>', ''].join('\n');
  const pureDeletion = ['<button type="button"', '  >', '  <svg></svg>', '</button>', ''].join('\n');
  const run = ratchetCase(baseWithLabelLine, pureDeletion);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /templates\/page\.html:1: \[a11y-button-name\]/);

  const textDeleted = ratchetCase(
    ['<button type="button">', '  Save', '</button>', ''].join('\n'),
    ['<button type="button">', '</button>', ''].join('\n'),
  );
  assert.equal(textDeleted.status, 1, textDeleted.stdout);
  assert.match(textDeleted.stdout, /\[a11y-button-name\]/);
});

test('--base catches role="tooltip" added to a container that already holds untouched links', () => {
  const base = ['<div popover="auto">', '  <a href="/docs">More</a>', '</div>', ''].join('\n');
  const edited = ['<div popover="auto" role="tooltip">', '  <a href="/docs">More</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /templates\/page\.html:2: \[no-interactive-in-tooltip\]/);
});

test('--base ignores an untouched tooltip link when a sibling line between it and the container is deleted', () => {
  const base = ['<div role="tooltip">', '<p>a</p>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div role="tooltip">', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('--base ignores an untouched tooltip link when a sibling line between it and the container is edited', () => {
  const base = ['<div role="tooltip">', '<p>a</p>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div role="tooltip">', '<p>b</p>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('--base catches a tooltip container end tag moved below an untouched link', () => {
  const base = ['<div role="tooltip">', '<p>a</p>', '</div>', '<a href="/x">l</a>', ''].join('\n');
  const edited = ['<div role="tooltip">', '<p>a</p>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /\[no-interactive-in-tooltip\]/);
});

test('--base catches a link pulled into a tooltip by deleting the tooltip\'s own end tag and the next wrapper start (#414)', () => {
  const base = ['<div role="tooltip">', '<p>a</p>', '</div>', '<div>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div role="tooltip">', '<p>a</p>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /\[no-interactive-in-tooltip\]/);
});

test('--base still ignores a balanced sibling element deleted above an untouched tooltip link (#375 guard)', () => {
  const base = ['<div role="tooltip">', '<p>a</p>', '<div><span>b</span></div>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div role="tooltip">', '<p>a</p>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('--base ignores a closing tag that is only re-indented above an untouched tooltip link (#414 follow-up)', () => {
  const base = ['<div role="tooltip">', '<div>', '<p>a</p>', '</div>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div role="tooltip">', '<div>', '<p>a</p>', '  </div>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('--base ignores edited text on a line ending in an end tag above an untouched tooltip link (#414 follow-up)', () => {
  const base = ['<div role="tooltip">', 'old</p>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div role="tooltip">', 'new</p>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('--base ignores unwrapping a wrapper whose start and end tags are in separate hunks (#414 follow-up)', () => {
  const base = ['<div role="tooltip">', '<div class="w">', '<p>a</p>', '</div>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div role="tooltip">', '<p>a</p>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('--base ignores moving an inner wrapper end tag below a link already inside the tooltip (#448)', () => {
  const base = ['<div role="tooltip">', '<div class="w">', '<p>a</p>', '</div>', '<a href="/x">l</a>', '<p>b</p>', '</div>', ''].join('\n');
  const edited = ['<div role="tooltip">', '<div class="w">', '<p>a</p>', '<a href="/x">l</a>', '</div>', '<p>b</p>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
});

test('--base still flags a link pulled into a tooltip when a later hunk adds an end tag of another name (#448)', () => {
  const base = ['<div role="tooltip">', '<p>a</p>', '</div>', '<div>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div role="tooltip">', '<p>a</p>', '<a href="/x">l</a>', '</div>', '<span></span>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 1, run.stdout + run.stderr);
});

test('--base MISSES a link pulled into a nested tooltip when both end tags look identical (known limit, #478)', () => {
  const base = ['<div class="o">', '<div role="tooltip">', '<p>a</p>', '</div>', '<a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div class="o">', '<div role="tooltip">', '<p>a</p>', '<a href="/x">l</a>', '</div>', '</div>', ''].join('\n');
  // Git reports "removed </div> at 4, added </div> at 6", so the added end tag cancels the gap (#448).
  // If this starts failing with status 1, the miss is fixed: flip the assertion and drop the Limit note.
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  // The same edit is caught when the whole tree is linted.
  withTempDir((dir) => {
    mkdirSync(join(dir, 'templates'), { recursive: true });
    writeFileSync(join(dir, 'templates', 'page.html'), edited);
    const full = runCheck(['templates'], dir);
    assert.equal(full.status, 1, full.stdout + full.stderr);
    assert.match(full.stdout, /\[no-interactive-in-tooltip\]/);
  });
});

test('data- is an alias only for hx-* attributes: data-role is not role (#448)', () => {
  const raw = (attrs) => `<button type="button" class="border px-2" ${attrs}>Go</button>\n`;
  const flagged = (html) => lintSourceEntries(html, 'sample.html').some((v) => v.rule === 'no-raw-button');
  assert.equal(flagged(raw('role="tab" data-role="x"')), false, 'real role="tab" exempts the button');
  assert.equal(flagged(raw('th:data-role="\'tab\'"')), true, 'th:data-role is not a role');
  assert.equal(flagged(raw('data-aria-pressed="true"')), true, 'data-aria-pressed is not aria-pressed');
  assert.equal(flagged(raw('aria-pressed="true"')), false);
});

test('parseUnifiedDiff keeps a removed line that itself starts with "--" (shown as "---")', () => {
  const diff = ['diff --git a/t.html b/t.html', '--- a/t.html', '+++ b/t.html', '@@ -3,2 +2,0 @@', '---note</p>', '-</div>', ''].join('\n');
  const gaps = parseUnifiedDiff(diff).get('t.html').closingGaps;
  assert.deepEqual([...gaps], [2]);
  const onlyDashes = ['diff --git a/t.html b/t.html', '--- a/t.html', '+++ b/t.html', '@@ -3 +2,0 @@', '---</div>', ''].join('\n');
  assert.deepEqual([...parseUnifiedDiff(onlyDashes).get('t.html').closingGaps], [2]);
});

test('--base catches role="tooltip" added on a multi-line container start tag over untouched links', () => {
  const base = ['<div', '  popover="auto"', '  class="x">', '  <p>a</p>', '  <a href="/x">l</a>', '</div>', ''].join('\n');
  const edited = ['<div', '  popover="auto"', '  role="tooltip"', '  class="x">', '  <p>a</p>', '  <a href="/x">l</a>', '</div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /\[no-interactive-in-tooltip\]/);
});

test('--base catches th:if + th:replace merged onto one tag by removing a wrapper line', () => {
  const base = ['<div th:if="${a}"', '  th:with="x=1">', '</div>', '<div', '  th:replace="~{f :: x}"></div>', ''].join('\n');
  const edited = ['<div th:if="${a}"', '  th:replace="~{f :: x}"></div>', ''].join('\n');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /\[no-thyme-if-replace-combo\]/);
});

test('--base still ignores untouched legacy violations next to an unrelated deletion', () => {
  const base = ['<p>gone</p>', '<span title="Legacy">old</span>', '<button type="button"><svg></svg></button>', ''].join('\n');
  const edited = base.replace('<p>gone</p>\n', '');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.doesNotMatch(run.stdout, /no-title-attr|a11y-button-name/, run.stdout);
});

test('--base ignores a legacy violation directly after each of two separate deletions', () => {
  const base = [
    '<p>gone</p>',
    '<span title="Legacy">old</span>',
    '<p>x</p>',
    '<p>gone2</p>',
    '<button type="button"><svg></svg></button>',
    '',
  ].join('\n');
  const edited = base.replace('<p>gone</p>\n', '').replace('<p>gone2</p>\n', '');
  const run = ratchetCase(base, edited);
  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.doesNotMatch(run.stdout, /no-title-attr|a11y-button-name/, run.stdout);
});

test('no-native-confirm: catches confirm() in th:attr onclick and javascript: URLs', () => {
  const html = [
    '<button th:attr="onclick=|return confirm(1)|">x</button>',
    '<a href="javascript:confirm(1)">y</a>',
    '<a th:href="|javascript:alert(1)|">z</a>',
    '<a href="/ok" th:attr="data-note=|confirm ok|">fine</a>',
    '',
  ].join('\n');
  const hits = lintSourceEntries(html, 'sample.html').filter((v) => v.rule === 'no-native-confirm');
  assert.deepEqual(hits.map((h) => h.line), [1, 2, 3]);
});

test('--base catches new th:attr onclick confirm() and javascript:confirm() hrefs', () => {
  const base = '<p>ok</p>\n';
  const run = ratchetCase(
    base,
    base + '<button type="button" th:attr="onclick=|return confirm(1)|">Go</button>\n<a href="javascript:confirm(1)">Go</a>\n',
  );
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /page\.html:2: \[no-native-confirm\]/);
  assert.match(run.stdout, /page\.html:3: \[no-native-confirm\]/);
});

// --- #365: no-hand-filter-form (UI-FLT-01), no-raw-button (UI-DET-07), no-plain-post-row-form (P6) ---
const hits = (html, rule, file = 'sample.html') => lintSourceEntries(html, file).filter((v) => v.rule === rule);

test('no-hand-filter-form: flags a hand-built GET filter form, spares the shared panel, search/export forms and opt-outs', () => {
  const html = [
    '<form method="get" action="/x"><select name="type"></select></form>',                         // 1 flagged
    '<form method="GET" th:action="@{/x}"><input type="text" name="q"></form>',                    // 2 flagged
    '<form hx-get="/x"><input type="checkbox" name="open"></form>',                                // 3 flagged (htmx GET)
    '<form method="get" data-filters-form><select name="type"></select></form>',                   // shared panel markup
    '<form method="get" data-not-filter-form="jump to page"><input type="text" name="p"></form>',  // documented opt-out
    '<form method="get"><input type="hidden" name="id"><button type="submit">Download</button></form>', // no filter control
    '<form method="get"><textarea name="t"></textarea></form>',                                    // not a filter
    '<form method="post"><select name="type"></select></form>',                                    // POST
    '<form hx-post="/x"><select name="type"></select></form>',                                     // htmx POST
    '<form method="get" th:replace="~{oconeco/filters :: panel(1)}"><select></select></form>',     // fragment call
    '<!-- ui-lint-ignore: no-hand-filter-form legacy admin page -->',
    '<form method="get"><select name="ignored"></select></form>',
    '<form method="get"><select name="ignored2"></select></form>',                                 // 13 flagged: marker only covers 12
    '',
  ].join('\n');
  assert.deepEqual(hits(html, 'no-hand-filter-form').map((h) => h.line), [1, 2, 3, 13]);
});

test('no-hand-filter-form: the lib filters fragment itself is exempt by path', () => {
  const html = '<form method="get"><select name="type"></select></form>\n';
  assert.equal(hits(html, 'no-hand-filter-form', 'oconeco-ui-lib/templates/oconeco/filters.html').length, 0);
  assert.equal(hits(html, 'no-hand-filter-form', 'app/templates/admin/routing.html').length, 1);
});

test('no-hand-filter-form: ignore marker needs a reason', () => {
  const html = '<!-- ui-lint-ignore: no-hand-filter-form -->\n<form method="get"><select name="t"></select></form>\n';
  const found = hits(html, 'no-hand-filter-form');
  assert.equal(found.length, 1);
  assert.match(found[0].message, /ui-lint-ignore needs a reason/);
});

test('no-raw-button: flags inline border+padding or solid-fill+padding buttons, spares btn-*, icon toggles, pills and menu rows', () => {
  const html = [
    '<button type="button" class="border px-3 py-1 rounded">Save</button>',                         // 1 flagged
    '<button type="submit" th:class="|rounded border-line-strong px-2 hover:bg-band|">Go</button>', // 2 flagged (th:class, border-*)
    '<button type="button" class="bg-accent text-surface px-3 py-1">Run</button>',                  // 3 flagged (solid fill)
    '<button type="button" class="hover:border px-2">Hover border</button>',                        // 4 flagged (variant stripped)
    '<button type="button" class="btn-secondary border px-3">Ok</button>',                          // btn-*
    '<button type="button" class="p-0.5 text-ink-muted"><svg></svg><span class="sr-only">x</span></button>', // padding only
    '<button type="button" class="border-0 px-2 bg-transparent">Plain</button>',                    // border-0
    '<button type="button" aria-pressed="true" class="border px-2 rounded-full">On</button>',        // state pill
    '<button type="button" role="tab" class="border px-2">Tab</button>',                             // tab
    '<a href="/x" class="border px-3 py-1">Link as button</a>',                                      // only <button>
    '<!-- ui-lint-ignore: no-raw-button composer chip -->',
    '<button type="button" class="border px-2">Ignored</button>',
    '<button type="button" class="border px-2">Not ignored</button>',                                // 13 flagged
    '',
  ].join('\n');
  assert.deepEqual(hits(html, 'no-raw-button').map((h) => h.line), [1, 2, 3, 4, 13]);
});

test('no-raw-button: the oconeco/button fragment itself is exempt by path', () => {
  const html = '<button type="button" class="border px-3">x</button>\n';
  assert.equal(hits(html, 'no-raw-button', 'oconeco-ui-lib/templates/oconeco/button.html').length, 0);
});

test('no-plain-post-row-form: flags non-HTMX POST forms in td / row-actions, spares hx-post, GET, and forms outside rows', () => {
  const html = [
    '<table><tbody><tr>',
    '<td><form method="post" action="/a"><button>Del</button></form></td>',                          // 2 flagged
    '<td><form method="POST" th:action="@{/b}"><button>Del</button></form></td>',                    // 3 flagged
    '<td><form method="post" hx-post="/c" hx-target="closest tr"><button>Del</button></form></td>',  // htmx
    '<td><form method="post" th:attr="hx-post=@{/d}"><button>Del</button></form></td>',              // htmx via th:attr
    '<td><form method="get" action="/e"><button>Open</button></form></td>',                          // GET
    '<td>',
    '<!-- ui-lint-ignore: no-plain-post-row-form export download needs a real navigation -->',
    '<form method="post" action="/f"><button>Export</button></form></td>',                           // ignored
    '</tr></tbody></table>',
    '<div class="flex row-actions"><form method="post" action="/g"><button>Del</button></form></div>', // 11 flagged
    '<form method="post" action="/h"><button>Save</button></form>',                                  // not in a row
    '',
  ].join('\n');
  assert.deepEqual(hits(html, 'no-plain-post-row-form').map((h) => h.line), [2, 3, 11]);
});

test('no-plain-post-row-form: a td-leading fragment (no <table>) is still treated as a cell', () => {
  const html = '<td><form method="post" action="/a"><button>Del</button></form></td>\n';
  assert.equal(hits(html, 'no-plain-post-row-form').length, 1);
});

test('--base flags the three #365 rules only on added lines and ignores untouched legacy ones', () => {
  const legacy = [
    '<form method="get"><select name="old"></select></form>',
    '<button type="button" class="border px-2">Old</button>',
    '<table><tr><td><form method="post" action="/old"><button>Old</button></form></td></tr></table>',
    '',
  ].join('\n');
  assert.equal(ratchetCase(legacy, legacy + '<p>unrelated</p>\n').status, 0);
  const run = ratchetCase(
    legacy,
    legacy + [
      '<form method="get"><select name="new"></select></form>',
      '<button type="button" class="border px-2">New</button>',
      '<table><tr><td><form method="post" action="/new"><button>New</button></form></td></tr></table>',
      '',
    ].join('\n'),
  );
  assert.equal(run.status, 1, run.stdout + run.stderr);
  assert.match(run.stdout, /page\.html:4: \[no-hand-filter-form\]/);
  assert.match(run.stdout, /page\.html:5: \[no-raw-button\]/);
  assert.match(run.stdout, /page\.html:6: \[no-plain-post-row-form\]/);
  assert.doesNotMatch(run.stdout, /page\.html:[123]:/);
});

test('no-plain-post-row-form: every htmx verb in every spelling spares a row form; a bare form still flags', () => {
  const spellings = (v) => [
    `hx-${v}="/x"`, `data-hx-${v}="/x"`, `th:hx-${v}="@{/x}"`, `th:data-hx-${v}="@{/x}"`,
    `th:attr="hx-${v}=@{/x}"`, `th:attrappend="data-hx-${v}=@{/x}"`, `th:attrprepend="hx-${v}=@{/x}"`,
  ];
  for (const v of ['post', 'put', 'patch', 'delete']) {
    for (const attr of spellings(v)) {
      const html = `<table><tbody><tr><td><form method="post" ${attr}><button>Go</button></form></td></tr></tbody></table>\n`;
      assert.equal(hits(html, 'no-plain-post-row-form').length, 0, `${v}: ${attr}`);
    }
  }
  const bare = '<table><tbody><tr><td><form method="post" hx-get="/x"><button>Go</button></form></td></tr></tbody></table>\n';
  assert.equal(hits(bare, 'no-plain-post-row-form').length, 1);
});

test('no-hand-filter-form: a GET-looking form carrying any non-GET htmx verb (any spelling) is not a filter form', () => {
  for (const v of ['post', 'put', 'patch', 'delete']) {
    for (const attr of [`hx-${v}="/x"`, `data-hx-${v}="/x"`, `th:hx-${v}="@{/x}"`, `th:data-hx-${v}="@{/x}"`,
      `th:attr="hx-${v}=@{/x}"`, `th:attrappend="hx-${v}=@{/x}"`, `th:attrprepend="data-hx-${v}=@{/x}"`]) {
      const html = `<form method="get" ${attr}><select name="t"></select></form>\n`;
      assert.equal(hits(html, 'no-hand-filter-form').length, 0, `${v}: ${attr}`);
    }
  }
  assert.equal(hits('<form method="get"><select name="t"></select></form>\n', 'no-hand-filter-form').length, 1);
});

// --- #365 follow-up: "attribute present in any spelling" is one shared helper for all three rules ---
test('no-raw-button: aria-pressed in any spelling marks a state pill, including inside th:attr / th:attrappend / th:attrprepend', () => {
  for (const attr of [
    'aria-pressed="true"', 'th:aria-pressed="${row.isOn}"',
    'th:attr="aria-pressed=${row.isOn}, data-id=${row.id}"', 'th:attr="data-id=${row.id}, aria-pressed=${row.isOn}"',
    'th:attrappend="aria-pressed=${row.isOn}"', 'th:attrprepend="aria-pressed=${row.isOn}"',
    'th:attr="title=${fn(a, b)}, aria-pressed=${row.isOn}"',
  ]) {
    const html = `<button type="button" ${attr} class="border px-2 rounded-full">On</button>\n`;
    assert.equal(hits(html, 'no-raw-button').length, 0, attr);
  }
  // a look-alike attribute must not spare the button
  const html = '<button type="button" th:attr="data-aria-pressed-x=${a}" class="border px-2">X</button>\n';
  assert.equal(hits(html, 'no-raw-button').length, 1);
});

test('no-raw-button: exempt roles are read from role, th:role and th:attr*; an unreadable role expression is not flagged', () => {
  const spared = [
    'role="tab"', 'role=" Tab "', `th:role="'menuitem'"`, 'th:role="|switch|"',
    `th:attr="role='tab', data-id=\${row.id}"`, `th:attrappend="role='option'"`,
    'th:role="${row.role}"', 'th:attr="role=${row.role}"', `th:attr="role=\${sel ? 'tab' : 'none'}"`,
  ];
  for (const attr of spared) {
    const html = `<button type="button" ${attr} class="border px-2">T</button>\n`;
    assert.equal(hits(html, 'no-raw-button').length, 0, attr);
  }
  const flagged = ['role="button"', `th:role="'button'"`, `th:attr="role='button'"`];
  for (const attr of flagged) {
    const html = `<button type="button" ${attr} class="border px-2">T</button>\n`;
    assert.equal(hits(html, 'no-raw-button').length, 1, attr);
  }
});

test('no-hand-filter-form: hx-get in any spelling (plain, data-, th:, th:data-, th:attr family) makes a GET filter form', () => {
  for (const attr of [
    'hx-get="/x"', 'data-hx-get="/x"', 'th:hx-get="@{/x}"', 'th:data-hx-get="@{/x}"',
    'th:attr="hx-get=@{/x}"', 'th:attr="data-hx-get=@{/x}, hx-target=\'#t\'"', 'th:attrappend="hx-get=@{/x}"', 'th:attrprepend="data-hx-get=@{/x}"',
  ]) {
    const html = `<form ${attr}><select name="t"></select></form>\n`;
    assert.equal(hits(html, 'no-hand-filter-form').length, 1, attr);
  }
  assert.equal(hits('<form th:attr="hx-target=\'#t\'"><select name="t"></select></form>\n', 'no-hand-filter-form').length, 0);
});

// --- #344: panel-option-keys (UI-TPL-14) ---
test('panel-option-keys: flags unknown keys in an inline opts map, with a did-you-mean, and spares valid maps', () => {
  const html = [
    `<th:block th:replace="~{oconeco/panel :: box('a', 'A', ~{:: b}, \${ {open: false, headingLevel: 'h3'} })}"></th:block>`,   // 1 ok
    `<th:block th:replace="~{oconeco/panel :: box('a', 'A', ~{:: b}, \${ {opne: false} })}"></th:block>`,                         // 2 typo
    `<th:block th:replace="~{oconeco/panel :: box('a', 'A', ~{:: b}, \${ {'resizeable': false, fit: false} })}"></th:block>`,     // 3 quoted typo
    `<th:block th:replace="~{oconeco/panel :: boxslots('a', 'A', ~{:: b}, \${ {help: g.help, bogus: 1} }, ~{:: r}, null, null)}"></th:block>`, // 4 unknown, no near match
    `<th:block th:replace="~{oconeco/panel :: box('a', 'A', ~{:: b}, \${opts})}"></th:block>`,                                    // variable: nothing to read
    `<th:block th:replace="~{oconeco/panel :: box('a', 'A', ~{:: b}, null)}"></th:block>`,                                        // null
    `<th:block th:replace="~{oconeco/panel :: box('a', 'A', ~{:: b}, \${ {:} })}"></th:block>`,                                   // empty map
    `<th:block th:replace="~{oconeco/panel :: box('a', 'A', ~{:: b}, #{open: false})}"></th:block>`,                              // 9 message-key syntax
    `<th:block th:replace="~{oconeco/panel :: panelfit('a', 'A', null, null, null, ~{:: b}, null, null, 'h2', true, false, null, null, null, null, true)}"></th:block>`, // old chain untouched
    `<th:block th:replace="~{oconeco/panel :: box('a', 'A', ~{:: b}, \${ {open: x != null ? {1,2}.size() > 1 : false, nope: 1} })}"></th:block>`, // 11 nested braces/commas
    '<!-- ui-lint-ignore: panel-option-keys experimental key under test -->',
    `<th:block th:replace="~{oconeco/panel :: box('a', 'A', ~{:: b}, \${ {zzz: 1} })}"></th:block>`,                               // ignored
    '',
  ].join('\n');
  const found = hits(html, 'panel-option-keys');
  assert.deepEqual(found.map((h) => h.line), [2, 3, 4, 8, 10]);
  assert.match(found[0].message, /unknown panel option "opne" \(did you mean "open"\?\)/);
  assert.match(found[1].message, /unknown panel option "resizeable" \(did you mean "resizable"\?\)/);
  assert.match(found[2].message, /unknown panel option "bogus"; allowed: open, resizable/);
  assert.match(found[3].message, /message key/);
  assert.match(found[4].message, /unknown panel option "nope"/);
});

test('panel-option-keys: th:insert works too, and the rule is listed', () => {
  const html = `<div th:insert="~{oconeco/panel :: box('a', 'A', ~{:: b}, \${ {headingLevl: 'h3'} })}"></div>\n`;
  assert.equal(hits(html, 'panel-option-keys').length, 1);
  const r = runCheck(['--list-rules']);
  assert.match(r.stdout, /panel-option-keys/);
});

test('panel-option-keys: the allowed list equals PanelOptions.KEYS in the lib', async () => {
  const { PANEL_OPTION_KEYS } = await import('./check.mjs');
  const kt = (await import('node:fs')).readFileSync(
    join(repoRoot, 'oconeco-ui-lib/src/main/kotlin/com/oconeco/ui/panel/PanelOptions.kt'), 'utf8');
  const list = /val KEYS: List<String> = listOf\(([\s\S]*?)\)\s*\n/.exec(kt)[1];
  const kotlinKeys = [...list.matchAll(/"([A-Za-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(PANEL_OPTION_KEYS, kotlinKeys);
});

test('panel-option-keys: every box call in the lib templates uses known keys', () => {
  const r = runCheck(['--rules', 'panel-option-keys', join(repoRoot, 'oconeco-ui-lib/src/main/resources/templates')]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
