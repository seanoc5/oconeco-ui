// Self-tests for scripts/ui-lint-metrics.sh (oconeco-ui#282):
//   - one passing and one failing sample per metric (filter_button, title_attr, gold_text across
//     every app palette, hand_filter_form, page_size_select, long_ago_date, muted_td, small_title);
//   - ratchet baseline behaviour (existing counts pass, lower counts pass, rising counts fail,
//     --update-baseline preserves existing app-local keys).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, '..', '..', 'scripts', 'ui-lint-metrics.sh');

function withTempHtml(html, fn, filename = 'sample.html') {
  const dir = mkdtempSync(join(tmpdir(), 'oc-ui-lint-'));
  try {
    const file = join(dir, filename);
    writeFileSync(file, html, 'utf8');
    return fn(file, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function run(...args) {
  return spawnSync('bash', [script, ...args], { encoding: 'utf8' });
}

test('filter_button: passing sample (<noscript> Apply, Clear filters button, POST submit) vs failing sample (>Filter</button> and GET filter submit)', () => {
  const passing = `
    <form method="get" action="/forums" data-filters-form>
      <input type="text" name="q" class="ui-input">
      <button type="button" data-filters-clear class="btn-secondary text-xs">Clear filters</button>
      <noscript><button type="submit" class="btn-primary text-xs">Apply</button></noscript>
    </form>
    <form method="post" action="/forums/1046/posts">
      <button type="submit" class="btn-primary">Post reply</button>
    </form>
  `;
  withTempHtml(passing, (file) => {
    const r = run('--count', 'filter_button', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '0');
  });

  const failing = `
    <form id="forums-filter-form" method="get" action="/forums">
      <input type="text" name="q">
      <button type="submit" class="btn-secondary">Filter</button>
    </form>
    <form method="get" action="/tags">
      <select name="status"><option value="">All</option></select>
      <button type="submit" class="btn-secondary">Apply</button>
    </form>
  `;
  withTempHtml(failing, (file) => {
    const r = run('--count', 'filter_button', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '2');
    const list = run('--list', 'filter_button', file);
    assert.match(list.stdout, /:4: \[filter_button\]/);
    assert.match(list.stdout, /:8: \[filter_button\]/);
  });
});

test('title_attr: passing sample (<title>, <abbr title=...>, hover-card trigger) vs failing sample (title= and th:title=)', () => {
  const passing = `<!DOCTYPE html>
    <html>
      <head><title>Discussion — Forum 1046</title></head>
      <body>
        <abbr title="Universal Unique Identifier">UUID</abbr>
        <button type="button" aria-label="Open detail page (o)" data-hover-card-trigger="hc-1">Open</button>
      </body>
    </html>
  `;
  withTempHtml(passing, (file) => {
    const r = run('--count', 'title_attr', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '0');
  });

  const failing = `
    <div>
      <button type="button" title="Delete row">×</button>
      <span th:title="\${row.fullTimestamp}" th:text="\${row.compactDate}">3 h</span>
    </div>
  `;
  withTempHtml(failing, (file) => {
    const r = run('--count', 'title_attr', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '2');
    const list = run('--list', 'title_attr', file);
    assert.match(list.stdout, /:3: \[title_attr\]/);
    assert.match(list.stdout, /:4: \[title_attr\]/);
  });
});

test('gold_text: per-app palette patterns distinguish gold text on light surfaces from valid tokens', () => {
  // Valid across all palettes: bg-accent text-accent-ink (dark ink on gold fill), checkbox fill, dark sidebar
  const passingAll = `
    <div>
      <button type="button" class="bg-accent text-accent-ink">New topic</button>
      <input type="checkbox" class="rounded border-line-strong text-accent focus:ring-accent">
      <span class="bg-sidebar-bg text-amber-300">Active</span>
      <a href="/forums/1046" class="text-link hover:underline">Discussion</a>
    </div>
  `;
  for (const app of ['shared-themes', 'corpusminder', 'fand-app', 'SAMlytics', 'civicstrata', 'spring-search-tempo']) {
    withTempHtml(passingAll, (file) => {
      const r = run('--app', app, '--count', 'gold_text', file);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(r.stdout.trim(), '0', `expected 0 for ${app}`);
    });
  }

  // text-accent on a link: valid in shared-themes/fand-app/SAMlytics/civicstrata/spring-search-tempo
  // (where light-theme --accent is >=4.5:1 dark blue/green/teal/indigo), but failing in corpusminder
  // (where legacy cm-navy-amber/light sets gold --accent #E9A21F/#F59E0B on white --surface).
  const textAccentSample = `<a href="/forums/1046" class="text-accent hover:underline">Discussion</a>\n`;
  withTempHtml(textAccentSample, (file) => {
    assert.equal(run('--app', 'shared-themes', '--count', 'gold_text', file).stdout.trim(), '0');
    assert.equal(run('--app', 'fand-app', '--count', 'gold_text', file).stdout.trim(), '0');
    assert.equal(run('--app', 'SAMlytics', '--count', 'gold_text', file).stdout.trim(), '0');
    assert.equal(run('--app', 'corpusminder', '--count', 'gold_text', file).stdout.trim(), '1');
  });

  // Literal text-amber-*/text-yellow-* and inline gold hex fail in every palette; text-warning fails in daisyUI/Bootstrap apps.
  const failingPalette = `
    <div>
      <span class="text-amber-600">Gold literal</span>
      <span style="color: #FCB806">Brand gold hex</span>
      <span class="text-warning">Warning amber</span>
    </div>
  `;
  withTempHtml(failingPalette, (file) => {
    assert.equal(run('--app', 'shared-themes', '--count', 'gold_text', file).stdout.trim(), '2');
    assert.equal(run('--app', 'corpusminder', '--count', 'gold_text', file).stdout.trim(), '2');
    assert.equal(run('--app', 'fand-app', '--count', 'gold_text', file).stdout.trim(), '3');
    assert.equal(run('--app', 'SAMlytics', '--count', 'gold_text', file).stdout.trim(), '3');
    assert.equal(run('--app', 'civicstrata', '--count', 'gold_text', file).stdout.trim(), '3');
    assert.equal(run('--app', 'spring-search-tempo', '--count', 'gold_text', file).stdout.trim(), '3');
  });
});

test('hand_filter_form: passing sample (oconeco/filters data-filters-form, POST form, data-not-filter-form) vs failing sample (hand-written GET filter form)', () => {
  const passing = `
    <form method="get" action="/forums" data-filters-form>
      <select name="stage"><option value="">All</option></select>
      <input type="text" name="q">
    </form>
    <form method="post" action="/forums">
      <input type="text" name="title">
    </form>
    <form method="get" action="/glossary" data-not-filter-form="standalone term lookup">
      <input type="text" name="term">
    </form>
  `;
  withTempHtml(passing, (file) => {
    const r = run('--count', 'hand_filter_form', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '0');
  });

  const failing = `
    <form method="get" action="/forums/1046/inputs" class="flex gap-2">
      <select name="type"><option value="">All</option></select>
      <input type="text" name="q" placeholder="Filter...">
    </form>
  `;
  withTempHtml(failing, (file) => {
    const r = run('--count', 'hand_filter_form', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '1');
  });
});

test('page_size_select: passing sample (pager data-pager-size, hidden size input, non-size select) vs failing sample (name="size" and name="content_size")', () => {
  const passing = `
    <div>
      <select data-pager-size aria-label="Rows per page"><option>20</option></select>
      <select name="stage"><option value="">All</option></select>
      <input type="hidden" name="size" value="20">
    </div>
  `;
  withTempHtml(passing, (file) => {
    const r = run('--count', 'page_size_select', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '0');
  });

  const failing = `
    <div>
      <select name="size" class="ui-select"><option>20</option><option>50</option></select>
      <select name="content_size" aria-label="Rows per page"><option>10</option></select>
    </div>
  `;
  withTempHtml(failing, (file) => {
    const r = run('--count', 'page_size_select', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '2');
  });
});

test('long_ago_date: passing sample (compact Cell.agoCompact / dateCompact) vs failing sample ("3 hours ago", "5m ago", Thymeleaf + " ago")', () => {
  const passing = `
    <table>
      <tr>
        <td>3 h</td>
        <td>2 wk</td>
        <td>10-03</td>
        <td>2025-11-19</td>
      </tr>
    </table>
  `;
  withTempHtml(passing, (file) => {
    const r = run('--count', 'long_ago_date', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '0');
  });

  const failing = `
    <table>
      <tr><td><time>3 hours ago</time></td></tr>
      <tr><td><span>5m ago</span></td></tr>
      <tr><td th:text="|\${row.lastBeat} ago|">0s ago</td></tr>
    </table>
  `;
  withTempHtml(failing, (file) => {
    const r = run('--count', 'long_ago_date', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '3');
  });
});

test('muted_td: passing sample (text-ink cells, muted span inside a cell, allow marker) vs failing sample (class, multi-line tag, th:classappend)', () => {
  const passing = `
    <table>
      <tr>
        <td class="text-ink">Name</td>
        <td><span class="text-ink-muted">inner hint</span></td>
        <td class="text-ink-muted" data-allow-muted-td="date is secondary metadata">2025-11-19</td>
        <td class="text-ink-muted-strong">other token</td>
      </tr>
    </table>
  `;
  withTempHtml(passing, (file) => {
    const r = run('--count', 'muted_td', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '0');
  });

  const failing = `
    <table>
      <tr>
        <td class="px-2 text-ink-muted">a</td>
        <td
          class="px-2"
          th:classappend="\${x} ? 'text-ink-muted' : ''">b</td>
        <td class="md:text-ink-muted">c</td>
      </tr>
    </table>
  `;
  withTempHtml(failing, (file) => {
    const r = run('--count', 'muted_td', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '3');
    assert.match(run('--list', 'muted_td', file).stdout, /:5: \[muted_td\]/);
  });
});

test('small_title: passing sample (text-base font-bold, allow marker, non-heading) vs failing sample (h2/h3 with text-sm font-semibold)', () => {
  const passing = `
    <h2 class="text-base font-bold">Panel</h2>
    <h3 class="text-sm font-medium">Sub</h3>
    <h3 class="text-sm font-semibold" data-allow-small-title="dense sidebar group label">Group</h3>
    <span class="text-sm font-semibold">not a heading</span>
  `;
  withTempHtml(passing, (file) => {
    const r = run('--count', 'small_title', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '0');
  });

  const failing = `
    <h2 class="text-sm font-semibold">One</h2>
    <h3 class="font-semibold text-sm text-ink"
        th:text="\${t}">Two</h3>
    <h2 class="text-base font-semibold">Other size, not a match</h2>
  `;
  withTempHtml(failing, (file) => {
    const r = run('--count', 'small_title', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), '2');
  });
});

test('ratchet baseline: existing counts pass, lower counts pass, rising counts fail, --update-baseline preserves other keys', () => {
  const sample = `
    <form method="get" action="/items">
      <select name="size"><option>20</option></select>
      <button type="submit" title="Filter rows">Filter</button>
    </form>
  `;
  withTempHtml(sample, (file, dir) => {
    const baseline = join(dir, 'ui-lint-baseline.txt');
    writeFileSync(baseline, 'literal_colors=4094\nhx_confirm=48\n', 'utf8');

    // Initialize/merge baseline
    const up = run('--baseline', baseline, '--update-baseline', file);
    assert.equal(up.status, 0, up.stderr);
    const content = readFileSync(baseline, 'utf8');
    assert.match(content, /^literal_colors=4094$/m);
    assert.match(content, /^hx_confirm=48$/m);
    assert.match(content, /^filter_button=1$/m);
    assert.match(content, /^title_attr=1$/m);
    assert.match(content, /^hand_filter_form=1$/m);
    assert.match(content, /^page_size_select=1$/m);

    // Same non-zero counts hold -> exit 0 (never hard-fails on existing debt)
    const hold = run('--baseline', baseline, file);
    assert.equal(hold.status, 0, hold.stderr);

    // Count rises -> exit 1
    writeFileSync(file, sample + '\n<span title="Extra tooltip">x</span>\n', 'utf8');
    const rose = run('--baseline', baseline, file);
    assert.equal(rose.status, 1);
    assert.match(rose.stderr, /title_attr rose from 1 to 2/);

    // Count falls below baseline -> exit 0
    writeFileSync(file, '<div>Clean template</div>\n', 'utf8');
    const fell = run('--baseline', baseline, file);
    assert.equal(fell.status, 0, fell.stderr);
    assert.match(fell.stdout, /fell below baseline/);
  });
});

test('oconeco-ui-lib shared templates stay at zero across all eight lint metrics (including title_attr, #284)', () => {
  const libTemplates = join(here, '..', '..', 'oconeco-ui-lib', 'src', 'main', 'resources', 'templates');
  const titleCount = run('--count', 'title_attr', libTemplates);
  assert.equal(titleCount.status, 0, titleCount.stderr);
  assert.equal(titleCount.stdout.trim(), '0', run('--list', 'title_attr', libTemplates).stdout);

  const summary = run(libTemplates);
  assert.equal(summary.status, 0, summary.stderr);
  for (const line of summary.stdout.trim().split('\n')) {
    assert.match(line, /^[a-z0-9_]+=0$/, `expected zero shared-lib debt, got: ${summary.stdout}\n${run('--list', libTemplates).stdout}`);
  }
});
