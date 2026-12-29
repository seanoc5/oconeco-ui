// Guard for docs/rules-index.md (oconeco-ui#336):
//   - every rule row in every area table is well-formed (exact 5 columns, starts with `| UI-<AREA>-<NN> |`,
//     non-empty Rule/Where/Date/From, valid YYYY-MM-DD date);
//   - no duplicate UI-* rule IDs anywhere in the index;
//   - `## Counts` header totals and per-area counts match the actual table rows and `grep -c "^| UI-"`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const rulesIndexPath = join(repoRoot, 'docs', 'rules-index.md');

/**
 * Split a Markdown table row on unescaped `|` characters outside HTML comments
 * (e.g. `<!-- card: 04 | ... -->`) and inline code spans (`` `...` ``).
 */
export function splitTableRow(line) {
  const withoutComments = line.replace(/<!--[\s\S]*?-->/g, '');
  const cells = [];
  let current = '';
  let inCode = false;

  for (let i = 0; i < withoutComments.length; i++) {
    const ch = withoutComments[i];
    if (ch === '\\' && withoutComments[i + 1] === '|') {
      current += '\\|';
      i++;
      continue;
    }
    if (ch === '`') {
      inCode = !inCode;
      current += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      cells.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current);
  return cells;
}

/**
 * Validate a rules-index.md document. Returns { errors, total, areaCounts, ids }.
 */
export function validateRulesIndex(markdown) {
  const lines = markdown.split(/\r?\n/);
  const errors = [];
  const areaCounts = new Map();
  const seenIds = new Map();

  let currentArea = null;
  let inCountsSection = false;
  let countsLine = null;
  let countsLineNumber = null;
  let grepUiLineCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const ln = i + 1;

    if (/^\| UI-/.test(line)) {
      grepUiLineCount++;
    }

    if (/^## Counts\s*$/.test(line)) {
      inCountsSection = true;
      currentArea = null;
      continue;
    }

    const areaMatch = line.match(/^## .*\(([A-Z]{3})\)\s*$/);
    if (areaMatch) {
      inCountsSection = false;
      currentArea = areaMatch[1];
      if (!areaCounts.has(currentArea)) {
        areaCounts.set(currentArea, 0);
      }
      continue;
    }

    if (/^## /.test(line)) {
      inCountsSection = false;
      currentArea = null;
      continue;
    }

    if (inCountsSection && !countsLine && /\d+\s+rules\s+in\s+\d+\s+areas/.test(line)) {
      countsLine = line;
      countsLineNumber = ln;
      continue;
    }

    if (!currentArea) continue;
    if (!line.trimStart().startsWith('|')) continue;
    if (/^\|\s*Id\s*\|\s*Rule\s*\|\s*Where\s*\|\s*Date\s*\|\s*From\s*\|$/.test(line.trim())) continue;
    if (/^\|\s*-+\s*(\|\s*-+\s*){4}\|$/.test(line.trim())) continue;

    if (!line.startsWith('|')) {
      errors.push(`line ${ln}: table row has leading whitespace before '|'`);
    }

    const parts = splitTableRow(line);
    const hasEdgePipes = parts.length >= 2 && parts[0].trim() === '' && parts[parts.length - 1].trim() === '';
    const cells = hasEdgePipes ? parts.slice(1, -1).map((c) => c.trim()) : null;

    if (!cells || cells.length !== 5) {
      const got = cells ? cells.length : parts.length;
      errors.push(`line ${ln} (${currentArea}): malformed table row — expected 5 columns, got ${got}: ${line.slice(0, 90)}`);
      continue;
    }

    const [id, rule, where, date, from] = cells;

    if (!/^UI-[A-Z]{3}-\d{2,}$/.test(id)) {
      errors.push(`line ${ln} (${currentArea}): malformed rule ID in column 1 (${JSON.stringify(id)}) — row must start with "| UI-${currentArea}-NN |"`);
      continue;
    }

    const expectedPrefix = `UI-${currentArea}-`;
    if (!id.startsWith(expectedPrefix)) {
      errors.push(`line ${ln} (${currentArea}): rule ID ${id} does not match area section (${currentArea})`);
    }

    if (!/^\| UI-/.test(line)) {
      errors.push(`line ${ln} (${id}): row does not start with "| UI-" (breaks grep -c "^| UI-")`);
    }

    if (!rule) errors.push(`line ${ln} (${id}): empty Rule column`);
    if (!where) errors.push(`line ${ln} (${id}): empty Where column`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errors.push(`line ${ln} (${id}): invalid Date column (${JSON.stringify(date)}), expected YYYY-MM-DD`);
    }
    if (!from) errors.push(`line ${ln} (${id}): empty From column`);

    if (seenIds.has(id)) {
      errors.push(`line ${ln}: duplicate rule ID ${id} (first declared on line ${seenIds.get(id)})`);
    } else {
      seenIds.set(id, ln);
    }

    areaCounts.set(currentArea, (areaCounts.get(currentArea) || 0) + 1);
  }

  const total = [...areaCounts.values()].reduce((sum, n) => sum + n, 0);

  if (grepUiLineCount !== total) {
    errors.push(`"^| UI-" line count (${grepUiLineCount}) does not match parsed rule rows (${total})`);
  }

  if (!countsLine) {
    errors.push('missing "## Counts" summary line ("<N> rules in <M> areas (...)")');
  } else {
    const summaryMatch = countsLine.match(/^(\d+)\s+rules\s+in\s+(\d+)\s+areas\s+\(([^)]+)\)/);
    if (!summaryMatch) {
      errors.push(`line ${countsLineNumber}: could not parse "## Counts" summary line`);
    } else {
      const statedTotal = Number(summaryMatch[1]);
      const statedAreas = Number(summaryMatch[2]);
      const nonEmptyAreas = [...areaCounts.entries()].filter(([, n]) => n > 0);

      if (statedTotal !== total) {
        errors.push(`line ${countsLineNumber}: "## Counts" states ${statedTotal} rules, actual is ${total}`);
      }
      if (statedAreas !== nonEmptyAreas.length) {
        errors.push(`line ${countsLineNumber}: "## Counts" states ${statedAreas} areas, actual non-empty areas is ${nonEmptyAreas.length}`);
      }

      const statedAreaMap = new Map();
      for (const item of summaryMatch[3].split(',')) {
        const m = item.trim().match(/^([A-Z]{3})\s+(\d+)$/);
        if (!m) {
          errors.push(`line ${countsLineNumber}: malformed area count token ${JSON.stringify(item.trim())}`);
          continue;
        }
        statedAreaMap.set(m[1], Number(m[2]));
      }

      for (const [area, actual] of nonEmptyAreas) {
        const stated = statedAreaMap.get(area);
        if (stated !== actual) {
          errors.push(`line ${countsLineNumber}: "## Counts" has ${area} ${stated ?? 'missing'}, actual is ${actual}`);
        }
      }
      for (const [area, stated] of statedAreaMap) {
        const actual = areaCounts.get(area) || 0;
        if (actual === 0) {
          errors.push(`line ${countsLineNumber}: "## Counts" lists ${area} ${stated}, but area has 0 rules`);
        }
      }
    }
  }

  return { errors, total, areaCounts, ids: [...seenIds.keys()] };
}

test('docs/rules-index.md has no duplicate UI-* IDs, no malformed rows, and accurate counts', () => {
  const markdown = readFileSync(rulesIndexPath, 'utf8');
  const result = validateRulesIndex(markdown);
  assert.deepEqual(result.errors, [], `docs/rules-index.md validation failed:\n${result.errors.join('\n')}`);
  assert.ok(result.total >= 248, `expected at least 248 rules, got ${result.total}`);
});

test('validator rejects malformed rows (extra leading pipes, wrong column count, wrong area prefix)', () => {
  const sample = [
    '# Sample index',
    '',
    '## Counts',
    '',
    '2 rules in 1 areas (PNL 2).',
    '',
    '## Panels (PNL)',
    '',
    '| Id | Rule | Where | Date | From |',
    '|---|---|---|---|---|',
    '| UI-PNL-01 | Valid rule with comment. <!-- card: 07 | UI-PNL-01: summary --> | SK | 2026-11-12 | #1 |',
    '| | SK | UI-PNL-05 | Malformed row with stray leading cells. | POL §3 | 2026-11-07 | #32 |',
  ].join('\n');

  const res = validateRulesIndex(sample);
  assert.ok(res.errors.some((e) => /malformed table row/.test(e)), `expected malformed row error, got: ${res.errors.join('; ')}`);

  const wrongArea = sample.replace(
    '| | SK | UI-PNL-05 | Malformed row with stray leading cells. | POL §3 | 2026-11-07 | #32 |',
    '| UI-GEN-05 | Wrong area prefix. | POL §3 | 2026-11-07 | #32 |',
  );
  const resWrongArea = validateRulesIndex(wrongArea);
  assert.ok(resWrongArea.errors.some((e) => /does not match area section/.test(e)), `expected area mismatch error, got: ${resWrongArea.errors.join('; ')}`);
});

test('validator rejects duplicate UI-* IDs', () => {
  const dup = [
    '# Sample index',
    '',
    '## Counts',
    '',
    '2 rules in 1 areas (JOB 2).',
    '',
    '## Long-running job status (JOB)',
    '',
    '| Id | Rule | Where | Date | From |',
    '|---|---|---|---|---|',
    '| UI-JOB-10 | First rule. | SK | 2026-12-09 | #204 |',
    '| UI-JOB-10 | Duplicate rule. | SK | 2026-12-10 | #230 |',
  ].join('\n');

  const res = validateRulesIndex(dup);
  assert.ok(res.errors.some((e) => /duplicate rule ID UI-JOB-10/.test(e)), `expected duplicate ID error, got: ${res.errors.join('; ')}`);
});

test('validator rejects stale total or per-area counts and tolerates code/comment pipes', () => {
  const valid = [
    '# Sample index',
    '',
    '## Counts',
    '',
    '2 rules in 1 areas (GEN 2).',
    '',
    '## General (GEN)',
    '',
    '| Id | Rule | Where | Date | From |',
    '|---|---|---|---|---|',
    '| UI-GEN-01 | Uses `a | b` in code span and <!-- card: 01 | UI-GEN-01: ok --> comment. | SK | 2026-10-07 | policy |',
    '| UI-GEN-02 | Second rule. | POL | 2026-10-07 | policy |',
  ].join('\n');
  assert.deepEqual(validateRulesIndex(valid).errors, []);

  const staleTotal = valid.replace('2 rules in 1 areas (GEN 2).', '1 rules in 1 areas (GEN 1).');
  const res = validateRulesIndex(staleTotal);
  assert.ok(res.errors.some((e) => /states 1 rules, actual is 2/.test(e)), `expected stale total error, got: ${res.errors.join('; ')}`);
  assert.ok(res.errors.some((e) => /has GEN 1, actual is 2/.test(e)), `expected stale area count error, got: ${res.errors.join('; ')}`);
});
