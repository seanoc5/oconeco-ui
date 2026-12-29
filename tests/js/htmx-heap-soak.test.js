// Run with: node --test tests/js/htmx-heap-soak.test.js
// Dependency-free unit tests for soak/htmx-heap-soak.js argument parsing, metric extraction,
// and bounded-growth evaluation (oconeco-ui#310).
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULTS,
  parseArgs,
  extractCdpMetrics,
  evaluateSoakGrowth,
} = require('./soak/htmx-heap-soak');

test('parseArgs returns defaults when invoked with no arguments', () => {
  const cfg = parseArgs([]);
  assert.deepEqual(cfg.htmxDirs, ['htmx-2', 'htmx-1']);
  assert.equal(cfg.warmupSwaps, 50);
  assert.equal(cfg.totalSwaps, 200);
  assert.equal(cfg.maxHeapDeltaBytes, DEFAULTS.maxHeapDeltaBytes);
  assert.equal(cfg.maxNodesDelta, DEFAULTS.maxNodesDelta);
  assert.equal(cfg.maxListenersDelta, DEFAULTS.maxListenersDelta);
});

test('parseArgs accepts overrides and rejects invalid combinations', () => {
  const cfg = parseArgs([
    '--htmx=htmx-2',
    '--warmup=20',
    '--swaps=100',
    '--rows=8',
    '--max-heap-mb=2.5',
    '--max-nodes=100',
    '--max-listeners=25',
  ]);
  assert.deepEqual(cfg.htmxDirs, ['htmx-2']);
  assert.equal(cfg.warmupSwaps, 20);
  assert.equal(cfg.totalSwaps, 100);
  assert.equal(cfg.rowsPerTable, 8);
  assert.equal(cfg.maxHeapDeltaBytes, Math.round(2.5 * 1024 * 1024));
  assert.equal(cfg.maxNodesDelta, 100);
  assert.equal(cfg.maxListenersDelta, 25);

  assert.throws(() => parseArgs(['--warmup=100', '--swaps=100']), RangeError);
  assert.throws(() => parseArgs(['--swaps=0']), RangeError);
  assert.throws(() => parseArgs(['--htmx=']), RangeError);
  assert.throws(() => parseArgs(['--bogus=1']), RangeError);
});

test('extractCdpMetrics maps Performance.getMetrics array to heap, nodes, and listeners', () => {
  const m = extractCdpMetrics([
    { name: 'Timestamp', value: 123 },
    { name: 'JSHeapUsedSize', value: 4_500_000 },
    { name: 'Nodes', value: 412 },
    { name: 'JSEventListeners', value: 64 },
  ]);
  assert.deepEqual(m, { jsHeapUsedSize: 4_500_000, nodes: 412, jsEventListeners: 64 });
});

test('evaluateSoakGrowth passes bounded growth and flags heap, node, or listener leaks', () => {
  const base = { jsHeapUsedSize: 5_000_000, nodes: 400, jsEventListeners: 60 };
  const ok = evaluateSoakGrowth(base, {
    jsHeapUsedSize: 5_500_000,
    nodes: 410,
    jsEventListeners: 62,
  });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.failures, []);

  const leaked = evaluateSoakGrowth(base, {
    jsHeapUsedSize: 15_000_000,
    nodes: 2400,
    jsEventListeners: 260,
  });
  assert.equal(leaked.ok, false);
  assert.equal(leaked.failures.length, 3);
  assert.match(leaked.failures[0], /JSHeapUsedSize/);
  assert.match(leaked.failures[1], /Nodes/);
  assert.match(leaked.failures[2], /JSEventListeners/);
});
