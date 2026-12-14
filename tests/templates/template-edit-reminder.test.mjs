// Self-tests for skill/hooks/template-edit-reminder.sh (oconeco-ui#282):
//   - card generated from docs/rules-index.md is <=20 lines and ends with the load-skill line;
//   - --check enforces zero drift between rules-index.md, active (non-retired) rule ids, and SKILL.md;
//   - Claude Code PostToolUse / PreToolUse JSON payloads trigger on templates/**/*.html only;
//   - scripts/sync-skill.sh copies the hook + reference/rules-index.md so it works inside containers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const hook = join(repoRoot, 'skill', 'hooks', 'template-edit-reminder.sh');
const syncScript = join(repoRoot, 'scripts', 'sync-skill.sh');
const rulesIndex = join(repoRoot, 'docs', 'rules-index.md');
const skillMd = join(repoRoot, 'skill', 'SKILL.md');

function runHook(args = [], { input = '', env = {} } = {}) {
  return spawnSync('bash', [hook, ...args], {
    input,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
}

test('--card outputs <=20 lines, cites active UI-* rule ids, and ends with the mandatory load-skill line', () => {
  const r = runHook(['--card']);
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trimEnd().split('\n');
  assert.ok(lines.length <= 20, `expected <=20 lines, got ${lines.length}`);
  assert.ok(lines.length >= 10, `expected card bullets, got ${lines.length}`);
  assert.equal(lines.at(-1), 'Load the oconeco-web-ui skill before writing markup.');
  for (const bullet of lines.slice(1, -1)) {
    assert.match(bullet, /^- UI-[A-Z]+-\d+/);
  }
});

test('--check passes on synced SKILL.md and fails if SKILL.md drifts or a cited rule is retired', () => {
  const ok = runHook(['--check']);
  assert.equal(ok.status, 0, ok.stderr);

  const dir = mkdtempSync(join(tmpdir(), 'oc-reminder-drift-'));
  try {
    // 1. Drift in SKILL.md fails --check
    const driftedSkill = join(dir, 'SKILL.md');
    writeFileSync(
      driftedSkill,
      readFileSync(skillMd, 'utf8').replace(
        'Load the oconeco-web-ui skill before writing markup.',
        'Drifted line.',
      ),
      'utf8',
    );
    const driftRes = runHook(['--check', driftedSkill]);
    assert.notEqual(driftRes.status, 0);

    // 2. Retiring a cited rule in rules-index.md fails --card / --check
    const retiredIndex = join(dir, 'rules-index.md');
    writeFileSync(
      retiredIndex,
      readFileSync(rulesIndex, 'utf8').replace(
        '| UI-FLT-04 | Filters apply on change',
        '| UI-FLT-04 | *Retired 2026-12-13.* Filters apply on change',
      ),
      'utf8',
    );
    const retiredRes = runHook(['--check'], { env: { OCONECO_RULES_INDEX: retiredIndex } });
    assert.notEqual(retiredRes.status, 0);
    assert.match(retiredRes.stderr, /retired rule id UI-FLT-04/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Claude Code hook mode fires on Edit/Write/MultiEdit of templates/**/*.html and ignores other files', () => {
  const card = runHook(['--card']).stdout.trimEnd();

  for (const [event, tool, filePath] of [
    ['PostToolUse', 'Edit', '/opt/work/corpusminder/src/main/resources/templates/fragments/forum-inputs-table.html'],
    ['PostToolUse', 'Write', 'templates/pages/home.html'],
    ['PreToolUse', 'Edit', 'oconeco-ui-lib/src/main/resources/templates/oconeco/table.html'],
  ]) {
    const payload = JSON.stringify({
      session_id: 'test-session',
      hook_event_name: event,
      tool_name: tool,
      tool_input: { file_path: filePath },
    });
    const r = runHook([], { input: payload });
    assert.equal(r.status, 0, r.stderr);
    const parsed = JSON.parse(r.stdout);
    assert.equal(parsed.hookSpecificOutput.hookEventName, event);
    assert.equal(parsed.hookSpecificOutput.additionalContext, card);
  }

  // MultiEdit with edits array containing a template path
  const multiPayload = JSON.stringify({
    session_id: 'test-session',
    hook_event_name: 'PostToolUse',
    tool_name: 'MultiEdit',
    tool_input: { edits: [{ file_path: 'src/main/resources/templates/admin/ui-kit.html' }] },
  });
  const mr = runHook([], { input: multiPayload });
  assert.equal(mr.status, 0);
  assert.equal(JSON.parse(mr.stdout).hookSpecificOutput.additionalContext, card);

  // Non-template paths produce empty stdout and exit 0
  for (const nonTemplate of [
    '/opt/work/corpusminder/src/main/kotlin/com/oconeco/ForumController.kt',
    'docs/index.html',
    'src/main/resources/static/js/app.js',
    'src/main/resources/templates/README.md',
  ]) {
    const r = runHook([], {
      input: JSON.stringify({
        session_id: 'test-session',
        hook_event_name: 'PostToolUse',
        tool_name: 'Edit',
        tool_input: { file_path: nonTemplate },
      }),
    });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '', `expected no output for ${nonTemplate}`);
  }

  // Opt-out env var suppresses output
  const optedOut = runHook([], {
    input: JSON.stringify({
      session_id: 'test-session',
      hook_event_name: 'PostToolUse',
      tool_name: 'Edit',
      tool_input: { file_path: 'templates/foo.html' },
    }),
    env: { OCONECO_UI_REMINDER: '0' },
  });
  assert.equal(optedOut.status, 0);
  assert.equal(optedOut.stdout, '');

  // Payloads larger than Linux MAX_ARG_STRLEN (128 KiB) must not fail with E2BIG
  const largeHtml = '<div>' + 'x'.repeat(200_000) + '</div>';
  const largeTemplate = runHook([], {
    input: JSON.stringify({
      session_id: 'test-session',
      hook_event_name: 'PostToolUse',
      tool_name: 'Write',
      tool_input: { file_path: 'src/main/resources/templates/pages/large.html', content: largeHtml },
    }),
  });
  assert.equal(largeTemplate.status, 0, largeTemplate.stderr);
  assert.equal(JSON.parse(largeTemplate.stdout).hookSpecificOutput.additionalContext, card);

  const largeNonTemplate = runHook([], {
    input: JSON.stringify({
      session_id: 'test-session',
      hook_event_name: 'PostToolUse',
      tool_name: 'Write',
      tool_input: { file_path: 'src/main/kotlin/LargeService.kt', content: largeHtml },
    }),
  });
  assert.equal(largeNonTemplate.status, 0, largeNonTemplate.stderr);
  assert.equal(largeNonTemplate.stdout, '');
});

test('sync-skill.sh copies the hook and reference/rules-index.md so the installed copy runs standalone', () => {
  const dest = mkdtempSync(join(tmpdir(), 'oc-skill-sync-'));
  try {
    const sync = spawnSync('bash', [syncScript], {
      encoding: 'utf8',
      env: { ...process.env, OCONECO_SKILL_DEST: dest, OCONECO_SKILL_FORCE: '1' },
    });
    assert.equal(sync.status, 0, sync.stderr);

    const installedHook = join(dest, 'hooks', 'template-edit-reminder.sh');
    const r = spawnSync('bash', [installedHook, '--check', join(dest, 'SKILL.md')], {
      encoding: 'utf8',
    });
    assert.equal(r.status, 0, r.stderr);
  } finally {
    rmSync(dest, { recursive: true, force: true });
  }
});
