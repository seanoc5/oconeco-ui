// Run with: node --test tests/mobile/playwright-config.test.js
// Unit tests for tests/mobile/playwright.config.js default worker cap and PW_WORKERS override (oconeco-ui#326).
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const configPath = path.join(__dirname, 'playwright.config.js');

function loadPlaywrightConfig(pwWorkers, { forceStub = false } = {}) {
  const hadPrev = Object.prototype.hasOwnProperty.call(process.env, 'PW_WORKERS');
  const prev = process.env.PW_WORKERS;
  const origLoad = Module._load;
  if (pwWorkers === undefined) {
    delete process.env.PW_WORKERS;
  } else {
    process.env.PW_WORKERS = pwWorkers;
  }
  // Allow running before `npm ci` by falling back to a minimal defineConfig stub when
  // @playwright/test is not installed (and allow tests to exercise that fallback explicitly).
  Module._load = function (request, parent, isMain) {
    if (request === '@playwright/test') {
      if (forceStub) return { defineConfig: (cfg) => ({ ...cfg }) };
      try {
        return origLoad.call(this, request, parent, isMain);
      } catch (err) {
        if (err && err.code === 'MODULE_NOT_FOUND') {
          return { defineConfig: (cfg) => ({ ...cfg }) };
        }
        throw err;
      }
    }
    return origLoad.call(this, request, parent, isMain);
  };
  delete require.cache[configPath];
  try {
    return require(configPath);
  } finally {
    Module._load = origLoad;
    delete require.cache[configPath];
    if (hadPrev) {
      process.env.PW_WORKERS = prev;
    } else {
      delete process.env.PW_WORKERS;
    }
  }
}

test('defaults workers to 4 when PW_WORKERS is unset or blank', () => {
  assert.equal(loadPlaywrightConfig(undefined).workers, 4);
  assert.equal(loadPlaywrightConfig('').workers, 4);
  assert.equal(loadPlaywrightConfig('   ').workers, 4);
});

test('loads cleanly without node_modules installed', () => {
  assert.equal(loadPlaywrightConfig(undefined, { forceStub: true }).workers, 4);
  assert.equal(loadPlaywrightConfig('2', { forceStub: true }).workers, 2);
});

test('accepts positive integer and percentage PW_WORKERS overrides', () => {
  assert.equal(loadPlaywrightConfig('1').workers, 1);
  assert.equal(loadPlaywrightConfig('2').workers, 2);
  assert.equal(loadPlaywrightConfig('8').workers, 8);
  assert.equal(loadPlaywrightConfig(' 6 ').workers, 6);
  assert.equal(loadPlaywrightConfig('50%').workers, '50%');
  assert.equal(loadPlaywrightConfig(' 25% ').workers, '25%');
});

test('rejects non-positive or malformed PW_WORKERS values instead of passing NaN to Playwright', () => {
  for (const bad of ['0', '-2', '2.5', '0%', '-50%', 'abc', '4abc', '99999999999999999999', '99999999999999999999%']) {
    assert.throws(
      () => loadPlaywrightConfig(bad),
      { name: 'RangeError', message: /Invalid PW_WORKERS=/ },
      `expected PW_WORKERS=${JSON.stringify(bad)} to throw RangeError`
    );
  }
});
