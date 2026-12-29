#!/usr/bin/env node
// Scheduled Chromium CDP heap soak for HTMX swaps across oconeco-ui widgets (oconeco-ui#310).
// Runs a larger swap loop (default 200 swaps; baseline at swap 50) without any JS tracking
// wrappers (so no observer/listener Maps retain references), triggers Chromium CDP garbage
// collection, reads Performance.getMetrics (JSHeapUsedSize, Nodes, JSEventListeners), and asserts
// bounded growth between warmup and final checkpoints to catch closure/detached-DOM leaks.
//
// Usage:
//   npm run test:soak
//   node soak/htmx-heap-soak.js --htmx=htmx-2,htmx-1 --warmup=50 --swaps=200

const { serveLeakApp, runHtmxSwaps, ORIGIN } = require('../lib/htmx-leak-fixture');

const DEFAULTS = Object.freeze({
  htmxDirs: ['htmx-2', 'htmx-1'],
  warmupSwaps: 50,
  totalSwaps: 200,
  rowsPerTable: 12,
  busyEvery: 25,
  // Bounded growth thresholds between warmup (swap 50) and final (swap 200) across 150 swaps.
  // A single leaked table/fragment adds ~180+ DOM nodes and tens of KB per swap (~27k nodes / 15+ MiB).
  maxHeapDeltaBytes: 4 * 1024 * 1024, // 4 MiB
  maxNodesDelta: 200,
  maxListenersDelta: 50,
});

function parsePositiveInt(raw, name) {
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new RangeError(`Invalid --${name}=${JSON.stringify(raw)}: expected a positive integer`);
  }
  return n;
}

function parseArgs(argv = process.argv.slice(2)) {
  const cfg = { ...DEFAULTS, htmxDirs: [...DEFAULTS.htmxDirs] };
  for (const arg of argv) {
    if (arg.startsWith('--htmx=')) {
      const dirs = arg
        .slice('--htmx='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (dirs.length === 0) throw new RangeError('Invalid --htmx: expected at least one htmx dir');
      cfg.htmxDirs = dirs;
    } else if (arg.startsWith('--warmup=')) {
      cfg.warmupSwaps = parsePositiveInt(arg.slice('--warmup='.length), 'warmup');
    } else if (arg.startsWith('--swaps=')) {
      cfg.totalSwaps = parsePositiveInt(arg.slice('--swaps='.length), 'swaps');
    } else if (arg.startsWith('--rows=')) {
      cfg.rowsPerTable = parsePositiveInt(arg.slice('--rows='.length), 'rows');
    } else if (arg.startsWith('--max-heap-mb=')) {
      const mb = Number(arg.slice('--max-heap-mb='.length));
      if (!Number.isFinite(mb) || mb <= 0) {
        throw new RangeError(`Invalid --max-heap-mb=${JSON.stringify(arg)}`);
      }
      cfg.maxHeapDeltaBytes = Math.round(mb * 1024 * 1024);
    } else if (arg.startsWith('--max-nodes=')) {
      cfg.maxNodesDelta = parsePositiveInt(arg.slice('--max-nodes='.length), 'max-nodes');
    } else if (arg.startsWith('--max-listeners=')) {
      cfg.maxListenersDelta = parsePositiveInt(arg.slice('--max-listeners='.length), 'max-listeners');
    } else {
      throw new RangeError(`Unknown argument: ${arg}`);
    }
  }
  if (cfg.totalSwaps <= cfg.warmupSwaps) {
    throw new RangeError(
      `--swaps (${cfg.totalSwaps}) must be greater than --warmup (${cfg.warmupSwaps})`
    );
  }
  return cfg;
}

function extractCdpMetrics(metricsList) {
  const byName = new Map();
  for (const m of metricsList || []) {
    byName.set(m.name, m.value);
  }
  return {
    jsHeapUsedSize: byName.get('JSHeapUsedSize') ?? 0,
    nodes: byName.get('Nodes') ?? 0,
    jsEventListeners: byName.get('JSEventListeners') ?? 0,
  };
}

function evaluateSoakGrowth(baseline, final, limits = DEFAULTS) {
  const delta = {
    jsHeapUsedSize: final.jsHeapUsedSize - baseline.jsHeapUsedSize,
    nodes: final.nodes - baseline.nodes,
    jsEventListeners: final.jsEventListeners - baseline.jsEventListeners,
  };
  const failures = [];
  if (delta.jsHeapUsedSize > limits.maxHeapDeltaBytes) {
    failures.push(
      `JSHeapUsedSize grew by ${(delta.jsHeapUsedSize / (1024 * 1024)).toFixed(2)} MiB ` +
        `(limit ${(limits.maxHeapDeltaBytes / (1024 * 1024)).toFixed(2)} MiB)`
    );
  }
  if (delta.nodes > limits.maxNodesDelta) {
    failures.push(`Nodes grew by ${delta.nodes} (limit ${limits.maxNodesDelta})`);
  }
  if (delta.jsEventListeners > limits.maxListenersDelta) {
    failures.push(
      `JSEventListeners grew by ${delta.jsEventListeners} (limit ${limits.maxListenersDelta})`
    );
  }
  return { ok: failures.length === 0, delta, failures };
}

function formatMiB(bytes) {
  return (bytes / (1024 * 1024)).toFixed(2) + ' MiB';
}

async function sampleAfterGc(page, cdp) {
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => setTimeout(resolve, 60))
      )
  );
  // Two major GC passes allow V8/Blink to reclaim detached DOM wrappers and weak refs cleanly.
  await cdp.send('HeapProfiler.collectGarbage');
  await new Promise((r) => setTimeout(r, 30));
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  return extractCdpMetrics(metrics);
}

async function runSoakForHtmx(chromium, htmxDir, cfg) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await serveLeakApp(page, htmxDir, { rowsPerTable: cfg.rowsPerTable });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('HeapProfiler.enable');

    await page.goto(`${ORIGIN}/page?gen=1`);
    await page.waitForSelector('#leak-t1[data-table-expand-watched="true"]');
    const htmxVersion = await page.evaluate(() => window.htmx.version.replace(/^v/, ''));

    const samples = [];
    const s0 = await sampleAfterGc(page, cdp);
    samples.push({ swap: 0, ...s0 });

    let nextGen = 2;
    let completed = 0;
    const checkpoints = [cfg.warmupSwaps];
    const measuredSpan = cfg.totalSwaps - cfg.warmupSwaps;
    if (measuredSpan >= 100) {
      checkpoints.push(cfg.warmupSwaps + Math.floor(measuredSpan / 2));
    }
    checkpoints.push(cfg.totalSwaps);

    for (const target of checkpoints) {
      const stepCount = target - completed;
      const lastGen = await runHtmxSwaps(page, stepCount, nextGen, { busyEvery: cfg.busyEvery });
      nextGen = lastGen + 1;
      completed = target;
      const snap = await sampleAfterGc(page, cdp);
      samples.push({ swap: completed, ...snap });
    }

    if (pageErrors.length > 0) {
      throw new Error(`Page errors during ${htmxDir} soak: ${pageErrors.join('; ')}`);
    }

    const baseline = samples.find((s) => s.swap === cfg.warmupSwaps);
    const final = samples[samples.length - 1];
    const verdict = evaluateSoakGrowth(baseline, final, cfg);

    console.log(`\n=== CDP Heap Soak: ${htmxDir} (htmx ${htmxVersion}, ${cfg.totalSwaps} swaps) ===`);
    for (const s of samples) {
      console.log(
        `  swap ${String(s.swap).padStart(3)}: ` +
          `JSHeapUsedSize=${formatMiB(s.jsHeapUsedSize).padStart(10)}  ` +
          `Nodes=${String(s.nodes).padStart(5)}  ` +
          `JSEventListeners=${String(s.jsEventListeners).padStart(4)}`
      );
    }
    console.log(
      `  delta (${cfg.warmupSwaps}->${cfg.totalSwaps}): ` +
        `JSHeapUsedSize=${formatMiB(verdict.delta.jsHeapUsedSize)}  ` +
        `Nodes=${verdict.delta.nodes >= 0 ? '+' : ''}${verdict.delta.nodes}  ` +
        `JSEventListeners=${verdict.delta.jsEventListeners >= 0 ? '+' : ''}${verdict.delta.jsEventListeners}`
    );

    if (!verdict.ok) {
      console.error(`  FAIL (${htmxDir}): ${verdict.failures.join('; ')}`);
    } else {
      console.log(`  PASS (${htmxDir})`);
    }
    return verdict;
  } finally {
    await browser.close();
  }
}

async function main() {
  const cfg = parseArgs();
  const { chromium } = require('@playwright/test');
  let allOk = true;
  for (const dir of cfg.htmxDirs) {
    const verdict = await runSoakForHtmx(chromium, dir, cfg);
    if (!verdict.ok) allOk = false;
  }
  if (!allOk) {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  DEFAULTS,
  parseArgs,
  extractCdpMetrics,
  evaluateSoakGrowth,
};
