const { parseArgs, getLaunchOptions } = require('../screens/ux-shots.js');
const { test, expect } = require('@playwright/test');
const os = require('os');
const path = require('path');

test('parseArgs defaults', () => {
  const opts = parseArgs(['http://localhost:3000']);
  expect(opts.baseURL).toBe('http://localhost:3000');
  expect(opts.loginPath).toBe('/');
  expect(opts.paths).toEqual(['/']);
  expect(opts.creds).toBe(path.join(os.homedir(), '.config/oconeco-ux-bot/credentials'));
});

test('parseArgs with --login-path', () => {
  const opts = parseArgs(['http://localhost:3000', '--login-path', '/profile']);
  expect(opts.baseURL).toBe('http://localhost:3000');
  expect(opts.loginPath).toBe('/profile');
});

test('getLaunchOptions for http', () => {
  const opts = getLaunchOptions('http://localhost:3000');
  expect(opts.args).toEqual(['--unsafely-treat-insecure-origin-as-secure=http://localhost:3000']);
});

test('getLaunchOptions for https', () => {
  const opts = getLaunchOptions('https://civicstrata.example.com');
  expect(opts.args).toBeUndefined();
});
