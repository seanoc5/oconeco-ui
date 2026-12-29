// Self-test for check.mjs (oconeco-ui#160): bad.html must fail with file:line for every
// violation, good.html must pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const run = (...a) => spawnSync(process.execPath, [join(here, 'check.mjs'), ...a], { encoding: 'utf8', cwd: here });

test('bad fixture fails and reports file:line for each violation', () => {
  const r = run('fixtures/bad.html');
  assert.equal(r.status, 1);
  const lines = r.stdout.trim().split('\n');
  assert.deepEqual(
    lines.map((l) => l.match(/^fixtures\/bad\.html:(\d+): \[whitespace-pre-children\] /)?.[1]),
    ['4', '9', '10', '11', '12', '14'],
  );
  assert.match(lines[0], /<dd class="text-sm whitespace-pre-wrap"> has whitespace-pre\* and child tags; move it to the text element/);
  assert.match(lines[4], /needs a reason/);
});

test('a fragment starting with a bare <tr> is still checked', () => {
  const r = run('fixtures/bad-fragment.html');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /^fixtures\/bad-fragment\.html:2: \[whitespace-pre-children\] <td /);
});

test('good fixture passes', () => {
  const r = run('fixtures/good.html');
  assert.equal(r.status, 0, r.stdout);
  assert.equal(r.stdout, '');
});

test('a directory is walked; no args is a usage error', () => {
  assert.equal(run('fixtures').status, 1);
  assert.equal(run('fixtures').stdout.trim().split('\n').length, 7);
  assert.equal(run().status, 2);
});
