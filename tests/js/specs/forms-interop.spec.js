const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

// forms.css + form-validate/dirty-guard/save-status together with main's components.css (#397), htmx-resilience
// error card (#373 / #264) and confirm dialog (#368 / #263) on one page: one error per failure, one question per leave.

const ROOT = path.join(__dirname, '..', '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let server; let origin; let submits;

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    res.setHeader('Content-Type', 'text/html');
    if (url.pathname === '/submit') { submits += 1; res.end('<!doctype html><title>done</title>done'); return; }
    if (url.pathname === '/save-fail' || url.pathname === '/panel-fail') { res.statusCode = 500; res.end('boom'); return; }
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; res.end('nf'); return; }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(() => server.close());

let pageErrors;
test.beforeEach(({ page }) => { submits = 0; pageErrors = []; page.on('pageerror', (e) => pageErrors.push(e.message)); });
test.afterEach(() => { expect(pageErrors).toEqual([]); });
const url = (testInfo) => `${origin}/tests/js/fixtures/forms-interop.html?htmx=${testInfo.project.metadata.htmxDir}`;

test('a failed field save shows one error (the status slot), a failed panel load shows the card', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(url(testInfo));
  await expect(page.locator('#panel .oc-resilience-error')).toHaveCount(1); // control: the card still works
  await page.fill('#title', 'changed');
  await page.press('#title', 'Tab');
  const slot = page.locator('#f-title [data-save-status]');
  await expect(slot).toHaveAttribute('data-state', 'failed');
  await expect(slot).toContainText('Retry');
  await expect(page.locator('#f-title .oc-resilience-error')).toHaveCount(0);
  await expect(page.locator('.oc-resilience-error')).toHaveCount(1); // only the panel's
  await expect(page.locator('#f-title [data-oc-resilience-retry]')).toHaveCount(0);
});

test('components.css input styles and forms.css grid do not fight', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(url(testInfo));
  expect(await page.$eval('.ui-form-grid', (g) => getComputedStyle(g).gridTemplateColumns.trim().split(/\s+/).length)).toBe(2);
  const m = await page.$eval('#name', (e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return { h: r.height, b: parseFloat(s.borderTopWidth), w: r.width }; });
  const col = await page.$eval('#name', (e) => e.closest('.ui-field').getBoundingClientRect().width);
  expect(m.h).toBeGreaterThanOrEqual(24);
  expect(m.b).toBeGreaterThan(0);
  expect(m.w).toBeLessThanOrEqual(col + 1);
  await page.focus('#name'); await page.focus('#title');
  const err = page.locator('#name-error');
  await expect(err).toBeVisible();
  const field = await page.$eval('#name', (e) => e.closest('.ui-field').getBoundingClientRect().height);
  await page.fill('#name', 'ok');
  await expect(err).toHaveCount(0);
  expect(await page.$eval('#name', (e) => e.closest('.ui-field').getBoundingClientRect().height)).toBe(field); // no jump
});

test('submit: invalid form shows validation, not the confirm dialog; a valid one asks once; cancel keeps it dirty', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(url(testInfo));
  let natives = 0;
  page.on('dialog', async (d) => { natives += 1; await d.dismiss(); });
  await page.click('#go');
  await expect(page.locator('#name-error')).toBeVisible();
  await expect(page.locator('dialog[open][data-oc-confirm-dialog]')).toHaveCount(0);
  await page.fill('#name', 'Acme');
  await page.click('#go');
  const dlg = page.locator('dialog[open][data-oc-confirm-dialog]');
  await expect(dlg).toHaveCount(1);
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('#f')).toHaveAttribute('data-dirty', 'true');
  expect(submits).toBe(0);
  await page.click('#go');
  await page.locator('dialog[open][data-oc-confirm-dialog]').getByRole('button', { name: 'Submit' }).click();
  await expect.poll(() => submits).toBe(1);
  expect(natives).toBe(0); // no beforeunload prompt or window.confirm on top of the confirm dialog
});

test('a boosted link asks the dirty-guard question once and cancelling stays on the page', async ({ page }, testInfo) => {
  await page.goto(url(testInfo));
  await page.fill('#name', 'typed');
  const seen = [];
  page.on('dialog', async (d) => { seen.push(d.type()); await d.dismiss(); });
  await page.click('#boosted');
  await expect.poll(() => seen.length).toBe(1);
  expect(seen).toEqual(['confirm']);
  await expect(page.locator('dialog[open][data-oc-confirm-dialog]')).toHaveCount(0);
  expect(page.url()).toContain('forms-interop.html');
});

test('invalid data-form-validate form: clicking a submit button with its own click handler shows errors, runs no handler, opens no dialog', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(url(testInfo));
  await page.evaluate(() => {
    window.__handlerRuns = 0;
    document.getElementById('go').addEventListener('click', () => { window.__handlerRuns += 1; });
  });
  await page.click('#go');
  await expect(page.locator('#name-error')).toBeVisible();
  await expect(page.locator('dialog[open][data-oc-confirm-dialog]')).toHaveCount(0);
  expect(await page.evaluate(() => window.__handlerRuns)).toBe(0);
  expect(submits).toBe(0);
  await page.fill('#name', 'Acme');
  await page.click('#go');
  await expect(page.locator('dialog[open][data-oc-confirm-dialog]')).toHaveCount(1); // valid: asks exactly once
});

test('formnovalidate button on an invalid data-form-validate form submits without validation', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(url(testInfo));
  await page.click('#draft');
  await expect.poll(() => submits).toBe(1);
});

test('formnovalidate button with data-oconeco-confirm on an invalid form asks exactly once, then submits', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto(url(testInfo));
  await page.click('#draft-confirm');
  const dlg = page.locator('dialog[open][data-oc-confirm-dialog]');
  await expect(dlg).toHaveCount(1);
  await dlg.getByRole('button', { name: 'Save draft' }).click();
  await expect.poll(() => submits).toBe(1);
  await expect(page.locator('dialog[open][data-oc-confirm-dialog]')).toHaveCount(0); // no second question
  await expect(page.locator('#name-error')).toHaveCount(0);
});
