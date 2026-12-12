// Run with: node --test tests/js/ux-shots.test.js
// Unit tests for tests/screens/ux-shots.js argument parsing and Chrome launch flags (oconeco-ui#256, #268).
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { parseArgs, getLaunchOptions } = require('../screens/ux-shots.js');

test('parseArgs defaults', () => {
  const opts = parseArgs(['http://localhost:3000/']);
  assert.equal(opts.baseURL, 'http://localhost:3000');
  assert.equal(opts.loginPath, '/');
  assert.deepEqual(opts.paths, ['/']);
  assert.equal(opts.creds, path.join(os.homedir(), '.config/oconeco-ux-bot/credentials'));
});

test('parseArgs with --login-path', () => {
  const opts = parseArgs(['http://localhost:3000', '--login-path', '/profile']);
  assert.equal(opts.baseURL, 'http://localhost:3000');
  assert.equal(opts.loginPath, '/profile');
});

test('getLaunchOptions for http', () => {
  const opts = getLaunchOptions('http://localhost:3000');
  assert.deepEqual(opts.args, ['--unsafely-treat-insecure-origin-as-secure=http://localhost:3000']);
});

test('getLaunchOptions for https', () => {
  const opts = getLaunchOptions('https://civicstrata.example.com');
  assert.equal(opts.args, undefined);
});
