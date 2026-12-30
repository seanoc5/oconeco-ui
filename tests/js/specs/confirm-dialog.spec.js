const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const THEMES_CSS = path.join(ROOT, 'oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css');
const ALL_THEMES = [...new Set([...fs.readFileSync(THEMES_CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  .matchAll(/data-theme="([a-z0-9-]+)"/g)].map((m) => m[1]))];

const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

let server;
let origin;
let requests;

test.beforeAll(async () => {
  requests = [];
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/own-handler-fixture') {
      res.setHeader('Content-Type', 'text/html');
      res.end(
        '<!doctype html><html><head><meta charset="utf-8"><title>own-handler</title>' +
        '<script src="/oconeco-ui-lib/src/main/resources/static/oconeco/js/confirm-dialog.js"></script>' +
        '</head><body>' +
        '<form id="own-form" method="post" action="/slow-submit">' +
        '<input name="note" value="n1" required>' +
        '<button id="own-handler-btn" name="op" value="ajax" ' +
        'data-oconeco-confirm="Permanently purge batch 7? This cannot be undone." data-oconeco-confirm-ok="Purge">Purge</button>' +
        '<button id="own-plain-btn" type="submit" name="op" value="native" ' +
        'data-oconeco-confirm="Permanently purge batch 8? This cannot be undone." data-oconeco-confirm-ok="Purge">Purge 8</button>' +
        '</form>' +
        '<script>window.__handlerRuns = 0; window.__submitEvents = 0;' +
        'document.addEventListener("submit", function () { window.__submitEvents++; });' +
        'document.getElementById("own-handler-btn").addEventListener("click", function (e) {' +
        ' e.preventDefault(); window.__handlerRuns++; fetch("/action/own-handler", { method: "POST", body: "op=ajax" }); });</script>' +
        '</body></html>'
      );
      return;
    }
    if (url.pathname === '/undelayed-own-handler-fixture') {
      const dir = url.searchParams.get('htmx') || 'htmx-2';
      res.setHeader('Content-Type', 'text/html');
      res.end(
        '<!doctype html><html><head><meta charset="utf-8"><title>undelayed-own-handler</title>' +
        '<script src="/tests/js/node_modules/' + dir + '/dist/htmx.min.js"></script>' +
        '<script src="/oconeco-ui-lib/src/main/resources/static/oconeco/js/confirm-dialog.js"></script>' +
        '</head><body><form id="uform" hx-post="/action/uform" hx-target="#out">' +
        '<input name="note" value="n1">' +
        '<button id="uform-btn" type="submit" name="op" value="purge" ' +
        'data-oconeco-confirm="Permanently purge batch 10? This cannot be undone." data-oconeco-confirm-ok="Purge">Purge 10</button>' +
        '</form><div id="out"></div>' +
        '<script>window.__uRuns = 0; document.getElementById("uform-btn").addEventListener("click", function (e) {' +
        ' e.preventDefault(); window.__uRuns++; fetch("/action/own-handler", { method: "POST", body: "op=ajax" }); });</script>' +
        '</body></html>'
      );
      return;
    }
    if (url.pathname === '/delayed-form-fixture') {
      const dir = url.searchParams.get('htmx') || 'htmx-2';
      const delayedForm = (id) =>
        '<form id="' + id + '" hx-post="/action/' + id + '" hx-trigger="submit delay:300ms" hx-target="#out">' +
        '<input name="note" value="n1">' +
        '<button id="' + id + '-btn" type="submit" name="op" value="purge" ' +
        'data-oconeco-confirm="Permanently purge batch 9? This cannot be undone." data-oconeco-confirm-ok="Purge">Purge 9</button>' +
        '</form>';
      res.setHeader('Content-Type', 'text/html');
      res.end(
        '<!doctype html><html><head><meta charset="utf-8"><title>delayed-form</title>' +
        '<script src="/tests/js/node_modules/' + dir + '/dist/htmx.min.js"></script>' +
        '<script src="/oconeco-ui-lib/src/main/resources/static/oconeco/js/confirm-dialog.js"></script>' +
        '</head><body><div id="forms">' + delayedForm('dform') + '</div><div id="out"></div>' +
        '<template id="dform-tpl">' + delayedForm('dform2') + '</template>' +
        '</body></html>'
      );
      return;
    }
    if (url.pathname === '/no-htmx-fixture') {
      res.setHeader('Content-Type', 'text/html');
      res.end(
        '<!doctype html><html><head><meta charset="utf-8"><title>no-htmx</title>' +
        '<script src="/oconeco-ui-lib/src/main/resources/static/oconeco/js/confirm-dialog.js"></script>' +
        '</head><body>' +
        '<form id="no-htmx-form" method="post" action="/slow-submit" hx-post="/action/no-htmx-form" ' +
        'data-oconeco-confirm="Permanently purge offline batch? This cannot be undone." data-oconeco-confirm-ok="Purge">' +
        '<button id="no-htmx-form-submit" type="submit" name="op" value="offline">Purge</button></form>' +
        '<a id="no-htmx-link" href="/action/no-htmx-link" hx-get="/action/no-htmx-link" ' +
        'data-oconeco-confirm="Permanently reset offline view? This cannot be undone." data-oconeco-confirm-ok="Reset">Reset</a>' +
        '<button id="no-htmx-btn" type="button" hx-delete="/action/no-htmx-btn" ' +
        'data-oconeco-confirm="Revoke offline token? This cannot be undone." data-oconeco-confirm-ok="Revoke">Revoke</button>' +
        '<script>window.__noHtmxBtnClicks = 0; document.getElementById("no-htmx-btn").addEventListener("click", function () { window.__noHtmxBtnClicks++; });</script>' +
        '</body></html>'
      );
      return;
    }
    if (url.pathname.startsWith('/action/') || url.pathname === '/slow-submit' || url.pathname === '/swap-region') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        requests.push({ method: req.method, path: url.pathname, body });
        res.setHeader('Content-Type', 'text/html');
        if (url.pathname === '/action/disable-key') {
          res.end('<button id="hx-state-pill" type="button" aria-pressed="false" aria-label="Status">Disabled</button>');
          return;
        }
        if (url.pathname === '/slow-submit') {
          res.end('<!doctype html><title>submitted</title><p id="landed">' + body + '</p>');
          return;
        }
        if (url.pathname === '/swap-region') {
          res.end(
            '<button id="swappable-trigger" type="button" hx-post="/action/swap-confirm" hx-target="#out" ' +
            'data-oconeco-confirm="Delete draft \'Swapped note\'? This cannot be undone." ' +
            'data-oconeco-confirm-ok="Delete draft">Delete draft</button>'
          );
          return;
        }
        res.end('done:' + req.method + ':' + url.pathname + (body ? ':' + body : ''));
      });
      return;
    }

    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.statusCode = 404;
      res.end('not found');
      return;
    }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = 'http://127.0.0.1:' + server.address().port;
});

test.afterAll(() => server.close());

test.beforeEach(async ({ page }, testInfo) => {
  requests = [];
  const dir = testInfo.project.metadata.htmxDir;
  await page.goto(origin + '/tests/js/fixtures/confirm-dialog.html?htmx=' + dir);
});

test('opens with item-specific message, Cancel on left with default focus, destructive Confirm on right, zero window.confirm', async ({ page }) => {
  const trigger = page.locator('#hx-delete-btn');
  await trigger.click();

  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-confirm-title]')).toHaveText('Delete corpus');
  await expect(dlg.locator('[data-confirm-message]')).toHaveText(
    "Permanently delete corpus 'Elections 2024'? This cannot be undone."
  );
  await expect(dlg.locator('[data-confirm-detail]')).toHaveText(
    '142 documents and all annotations will be removed.'
  );

  const cancelBtn = dlg.locator('.oc-confirm-dialog__cancel');
  const confirmBtn = dlg.locator('.oc-confirm-dialog__confirm');
  await expect(cancelBtn).toHaveText('Cancel');
  await expect(confirmBtn).toHaveText('Delete corpus');
  await expect(confirmBtn).toHaveClass(/\bbtn-danger\b/);

  // Cancel sits to the left of Confirm visually.
  const cancelBox = await cancelBtn.boundingBox();
  const confirmBox = await confirmBtn.boundingBox();
  expect(cancelBox.x + cancelBox.width).toBeLessThanOrEqual(confirmBox.x + 1);

  // Cancel has default focus, so accidental Enter cancels instead of deleting.
  await expect(cancelBtn).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dlg).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(requests).toHaveLength(0);
  expect(await page.evaluate(() => window.__nativeConfirmCalls)).toBe(0);
});

test('Escape closes only the confirm dialog, never an underlying keymap layer, and restores focus', async ({ page }) => {
  // Register an underlying keymap layer (e.g. an expanded table row).
  await page.evaluate(() => {
    window.__outerLayerPopped = 0;
    window.keymap.pushLayer('test.outer-row', () => { window.__outerLayerPopped++; });
  });

  const trigger = page.locator('#hx-delete-btn');
  await trigger.click();
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dlg).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(requests).toHaveLength(0);
  expect(await page.evaluate(() => window.__outerLayerPopped)).toBe(0);

  // A subsequent Escape now reaches the underlying layer as expected.
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__outerLayerPopped)).toBe(1);
});

test('Tab and Shift+Tab keep focus trapped strictly inside the open dialog', async ({ page }) => {
  await page.locator('#hx-delete-btn').click();
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  const cancelBtn = dlg.locator('.oc-confirm-dialog__cancel');
  const confirmBtn = dlg.locator('.oc-confirm-dialog__confirm');

  await expect(cancelBtn).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(confirmBtn).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancelBtn).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(confirmBtn).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(cancelBtn).toBeFocused();

  await cancelBtn.click();
  await expect(dlg).toBeHidden();
});

test('backdrop click cancels and restores focus', async ({ page }) => {
  const trigger = page.locator('#hx-delete-btn');
  await trigger.click();
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();

  await page.mouse.click(5, 5);
  await expect(dlg).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(requests).toHaveLength(0);
});

test('Confirming an HTMX trigger fires the request cleanly with zero window.confirm calls', async ({ page }) => {
  await page.locator('#hx-delete-btn').click();
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();

  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(dlg).toBeHidden();
  await expect(page.locator('#out')).toHaveText('done:DELETE:/action/delete-corpus');
  expect(requests).toHaveLength(1);
  expect(requests[0].method).toBe('DELETE');
  expect(await page.evaluate(() => window.__nativeConfirmCalls)).toBe(0);
  expect(await page.evaluate(() => window.__nativeAlertCalls)).toBe(0);
});

test('HTMX destructive state pill opens confirm dialog and swaps only on Confirm', async ({ page }) => {
  const pill = page.locator('#hx-state-pill');
  await pill.click();
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-confirm-message]')).toContainText("Disable API key 'Production'");

  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#hx-state-pill')).toHaveText('Disabled');
  await expect(page.locator('#hx-state-pill')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__nativeConfirmCalls)).toBe(0);
});

test('HTMX multi-submit form only prompts for destructive submitter and preserves submitter value', async ({ page }) => {
  // Non-destructive Save button runs immediately without dialog.
  await page.locator('#hx-form-save').click();
  await expect(page.locator('dialog[data-oc-confirm-dialog]')).toBeHidden();
  await expect(page.locator('#out')).toContainText('op=save');

  // Destructive Purge button opens dialog and preserves op=purge on confirm.
  await page.locator('#hx-form-purge').click();
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-confirm-message]')).toContainText('Permanently purge 12 archived concepts');
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#out')).toContainText('op=purge');
  expect(await page.evaluate(() => window.__nativeConfirmCalls)).toBe(0);
});

test('standard non-HTMX form waits for Confirm, preserves submitter payload, and ignores non-submit children', async ({ page }) => {
  // Non-submit button and link inside a confirm form must NOT trigger the form confirm dialog.
  await page.locator('#plain-form-preview').click();
  await expect(page.locator('dialog[data-oc-confirm-dialog]')).toBeHidden();
  expect(await page.evaluate(() => window.__previewClicks)).toBe(1);

  await page.locator('#plain-form-help').click();
  await expect(page.locator('dialog[data-oc-confirm-dialog]')).toBeHidden();
  expect(page.url()).toContain('#help-inside-form');

  // Submit button opens confirm dialog BEFORE busy-dialog opens.
  await page.locator('#plain-form-submit').click();
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();
  await expect(page.locator('[data-oc-busy-dialog]')).toHaveCount(0);

  // Cancelling prevents submission.
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  await expect(dlg).toBeHidden();
  expect(requests).toHaveLength(0);

  // Confirming submits with submitter name/value intact.
  await page.locator('#plain-form-submit').click();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#landed')).toHaveText('confirmAction=purge-q4');
  expect(requests).toHaveLength(1);
});

test('standard link (primary kind) and standalone button only execute on Confirm', async ({ page }) => {
  // Link with kind=primary
  await page.locator('#plain-link').click();
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('.oc-confirm-dialog__confirm')).toHaveClass(/\bbtn-primary\b/);
  await expect(dlg.locator('[data-confirm-icon]')).toBeHidden();

  await dlg.locator('.oc-confirm-dialog__cancel').click();
  expect(page.url()).not.toContain('#purged-via-link');

  await page.locator('#plain-link').click();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  expect(page.url()).toContain('#purged-via-link');

  // Standalone button with JS click handler
  await page.locator('#plain-btn').click();
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('.oc-confirm-dialog__confirm')).toHaveClass(/\bbtn-danger\b/);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  expect(await page.evaluate(() => window.__plainBtnClicks)).toBe(0);

  await page.locator('#plain-btn').click();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#log')).toHaveText('plain-btn:1');
});

test('programmatic API resolves true/false, handles missing fragment lazily, and rejects blank messages', async ({ page }) => {
  // Remove pre-rendered dialog to verify lazy fallback creation matches contract.
  await page.evaluate(() => document.getElementById('oc-confirm-dialog').remove());

  const blankResult = await page.evaluate(() => window.OconecoConfirmDialog.confirm('   '));
  expect(blankResult).toBe(false);

  await page.evaluate(() => {
    window.__pCancel = window.OconecoConfirmDialog.confirm({
      title: 'Purge index',
      message: "Rebuild and wipe Solr collection 'main'? Search will be unavailable for 3 minutes.",
      confirmLabel: 'Wipe collection'
    });
  });
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();
  await expect(dlg.locator('.oc-confirm-dialog__cancel')).toBeFocused();
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__pCancel)).toBe(false);

  await page.evaluate(() => {
    window.__pOk = window.OconecoConfirmDialog.confirm(
      "Send broadcast email to 140 members? Messages cannot be unsent."
    );
  });
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  expect(await page.evaluate(() => window.__pOk)).toBe(true);
  expect(await page.evaluate(() => window.__nativeConfirmCalls)).toBe(0);
});

test('data-hx-* triggers and hx-boost="true" links/forms prompt exactly once via htmx:confirm', async ({ page }) => {
  // Count how many times the dialog opens.
  await page.evaluate(() => {
    window.__confirmOpens = 0;
    const orig = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () {
      if (this.hasAttribute('data-oc-confirm-dialog')) window.__confirmOpens++;
      return orig.apply(this, arguments);
    };
  });

  const dlg = page.locator('dialog[data-oc-confirm-dialog]');

  // 1. data-hx-delete button
  await page.locator('#data-hx-btn').click();
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#out')).toHaveText('done:DELETE:/action/data-hx-delete');
  expect(await page.evaluate(() => window.__confirmOpens)).toBe(1);

  // 2. hx-boost="true" form
  await page.locator('#boosted-form-submit').click();
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#out')).toHaveText('done:POST:/action/boosted-form:job=nightly');
  expect(await page.evaluate(() => window.__confirmOpens)).toBe(2);

  // 3. hx-boost="true" link
  await page.locator('#boosted-link').click();
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#out')).toHaveText('done:GET:/action/boosted-link');
  expect(await page.evaluate(() => window.__confirmOpens)).toBe(3);
  expect(await page.evaluate(() => window.__nativeConfirmCalls)).toBe(0);
});

test('double-load guard and HTMX swap cleanup leave zero duplicate or leaked listeners', async ({ page }) => {
  // Load confirm-dialog.js a second time dynamically (simulates accidental duplicate include).
  await page.evaluate(() => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js/confirm-dialog.js';
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  }));

  // Repeatedly swap the trigger region via HTMX, then confirm once and verify exactly one request fires.
  for (let i = 0; i < 3; i++) {
    await page.locator('#swap-region-btn').click();
    await expect(page.locator('#swappable-trigger')).toHaveAttribute(
      'data-oconeco-confirm',
      "Delete draft 'Swapped note'? This cannot be undone."
    );
  }
  requests = [];

  await page.locator('#swappable-trigger').click();
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#out')).toHaveText('done:POST:/action/swap-confirm');
  expect(requests).toHaveLength(1);
});

test('Ctrl-click and Shift-click on a confirm button still require confirmation', async ({ page }) => {
  const btn = page.locator('#plain-btn');
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');

  // Ctrl-click: must open dialog and not run click handler until confirmed.
  await btn.click({ modifiers: ['Control'] });
  await expect(dlg).toBeVisible();
  expect(await page.evaluate(() => window.__plainBtnClicks)).toBe(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  await expect(dlg).toBeHidden();
  expect(await page.evaluate(() => window.__plainBtnClicks)).toBe(0);

  await btn.click({ modifiers: ['Control'] });
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#log')).toHaveText('plain-btn:1');

  // Shift-click: must open dialog and not run click handler until confirmed.
  await btn.click({ modifiers: ['Shift'] });
  await expect(dlg).toBeVisible();
  expect(await page.evaluate(() => window.__plainBtnClicks)).toBe(1);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  await expect(dlg).toBeHidden();
  expect(await page.evaluate(() => window.__plainBtnClicks)).toBe(1);

  await btn.click({ modifiers: ['Shift'] });
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#log')).toHaveText('plain-btn:2');
});

test('modifier clicks and middle click on confirm links (plain and boosted) never navigate unconfirmed', async ({ page, context }) => {
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  const popups = [];
  context.on('page', (p) => popups.push(p));

  // Plain link: Ctrl/Shift/Alt/Meta clicks and middle-click must ask, open zero new tabs, and fire zero requests on cancel.
  const plainLink = page.locator('#plain-http-link');
  for (const opts of [
    { modifiers: ['Control'] },
    { modifiers: ['Shift'] },
    { modifiers: ['Alt'] },
    { modifiers: ['Meta'] },
    { button: 'middle' }
  ]) {
    await plainLink.click(opts);
    await expect(dlg).toBeVisible();
    expect(requests).toHaveLength(0);
    expect(popups).toHaveLength(0);
    await dlg.locator('.oc-confirm-dialog__cancel').click();
    await expect(dlg).toBeHidden();
    expect(requests).toHaveLength(0);
    expect(popups).toHaveLength(0);
  }

  // Right-click (context menu) must not open the confirm dialog.
  await plainLink.click({ button: 'right' });
  await expect(dlg).toBeHidden();
  expect(requests).toHaveLength(0);

  // Boosted link: Ctrl-click (ignored by htmx) and middle-click (auxclick) must also ask and never bypass.
  const boostedLink = page.locator('#boosted-link');
  for (const opts of [{ modifiers: ['Control'] }, { button: 'middle' }]) {
    await boostedLink.click(opts);
    await expect(dlg).toBeVisible();
    expect(requests).toHaveLength(0);
    expect(popups).toHaveLength(0);
    await dlg.locator('.oc-confirm-dialog__cancel').click();
    await expect(dlg).toBeHidden();
    expect(requests).toHaveLength(0);
    expect(popups).toHaveLength(0);
  }

  // Confirming a Ctrl-click on a boosted link runs the action once without opening a second tab or prompting twice.
  await page.evaluate(() => {
    window.__confirmOpens = 0;
    const orig = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () {
      if (this.hasAttribute('data-oc-confirm-dialog')) window.__confirmOpens++;
      return orig.apply(this, arguments);
    };
  });
  await boostedLink.click({ modifiers: ['Control'] });
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#out')).toHaveText('done:GET:/action/boosted-link');
  expect(requests).toHaveLength(1);
  expect(popups).toHaveLength(0);
  expect(await page.evaluate(() => window.__confirmOpens)).toBe(1);

  // Confirming a middle-click on a plain link navigates in the current tab only after Confirm.
  requests = [];
  await plainLink.click({ button: 'middle' });
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page).toHaveURL(/\/action\/plain-http-link$/);
  expect(requests).toHaveLength(1);
  expect(popups).toHaveLength(0);
});

test('boosted form and link inside hx-disable / data-hx-disable still require confirmation', async ({ page }) => {
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');

  // Boosted form inside hx-disable
  await page.locator('#disabled-boosted-form-submit').click();
  await expect(dlg).toBeVisible();
  expect(requests).toHaveLength(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  await expect(dlg).toBeHidden();
  expect(requests).toHaveLength(0);

  // Boosted link inside data-hx-disable
  await page.locator('#disabled-boosted-link').click();
  await expect(dlg).toBeVisible();
  expect(requests).toHaveLength(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  await expect(dlg).toBeHidden();
  expect(requests).toHaveLength(0);

  // Confirming the disabled boosted form submits natively with submitter payload intact.
  await page.locator('#disabled-boosted-form-submit').click();
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#landed')).toHaveText('op=disabled-form');
  expect(requests).toHaveLength(1);
});

test('elements inserted without htmx.process still require confirmation', async ({ page }) => {
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');

  // Insert unprocessed elements dynamically (button with hx-delete + JS listener, boosted link, boosted form).
  await page.evaluate(() => {
    window.__unprocBtnClicks = 0;
    const region = document.getElementById('boosted-region');
    const wrap = document.createElement('div');
    wrap.innerHTML =
      '<button id="unproc-hx-btn" type="button" hx-delete="/action/unproc-btn" ' +
      'data-oconeco-confirm="Delete unprocessed item? This cannot be undone." data-oconeco-confirm-ok="Delete">Delete</button>' +
      '<a id="unproc-boosted-link" href="/action/unproc-link" ' +
      'data-oconeco-confirm="Reset unprocessed view? This cannot be undone." data-oconeco-confirm-ok="Reset">Reset</a>' +
      '<form id="unproc-boosted-form" method="post" action="/slow-submit" ' +
      'data-oconeco-confirm="Purge unprocessed batch? This cannot be undone." data-oconeco-confirm-ok="Purge">' +
      '<button id="unproc-boosted-submit" type="submit" name="op" value="unproc">Purge</button></form>';
    region.appendChild(wrap);
    document.getElementById('unproc-hx-btn').addEventListener('click', () => {
      window.__unprocBtnClicks++;
    });
  });

  // 1. Unprocessed button with hx-delete
  await page.locator('#unproc-hx-btn').click();
  await expect(dlg).toBeVisible();
  expect(await page.evaluate(() => window.__unprocBtnClicks)).toBe(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  expect(await page.evaluate(() => window.__unprocBtnClicks)).toBe(0);

  await page.locator('#unproc-hx-btn').click();
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  expect(await page.evaluate(() => window.__unprocBtnClicks)).toBe(1);

  // 2. Unprocessed boosted link
  await page.locator('#unproc-boosted-link').click();
  await expect(dlg).toBeVisible();
  expect(requests).toHaveLength(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  expect(requests).toHaveLength(0);

  // 3. Unprocessed boosted form
  await page.locator('#unproc-boosted-submit').click();
  await expect(dlg).toBeVisible();
  expect(requests).toHaveLength(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  expect(requests).toHaveLength(0);

  await page.locator('#unproc-boosted-submit').click();
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#landed')).toHaveText('op=unproc');
  expect(requests).toHaveLength(1);
});

test('form with non-submit hx-trigger (hx-get hx-trigger="change") still confirms native submit', async ({ page }) => {
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');

  await page.locator('#non-submit-hx-submit').click();
  await expect(dlg).toBeVisible();
  expect(requests).toHaveLength(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  await expect(dlg).toBeHidden();
  expect(requests).toHaveLength(0);

  await page.locator('#non-submit-hx-submit').click();
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#landed')).toHaveText('note=batch-7&op=native-submit');
  expect(requests).toHaveLength(1);
});

test('submit button with its own click handler (preventDefault + fetch) asks before the handler runs (#371)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'htmx-2.0.11', 'fixture does not load htmx');
  await page.goto(origin + '/own-handler-fixture');
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');

  // Cancel: the handler never runs and nothing is sent.
  await page.locator('#own-handler-btn').click();
  await expect(dlg).toBeVisible();
  expect(await page.evaluate(() => window.__handlerRuns)).toBe(0);
  expect(requests).toHaveLength(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  await expect(dlg).toBeHidden();
  expect(await page.evaluate(() => window.__handlerRuns)).toBe(0);
  expect(requests).toHaveLength(0);

  // Confirm: exactly one prompt, then the handler runs once.
  await page.locator('#own-handler-btn').click();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(dlg).toBeHidden();
  await expect.poll(() => requests.length).toBe(1);
  expect(await page.evaluate(() => window.__handlerRuns)).toBe(1);

  // A plain submit button with the attribute still asks once, keeps name/value, and submits natively.
  await page.locator('#own-plain-btn').click();
  await expect(dlg).toBeVisible();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#landed')).toHaveText('note=n1&op=native');
});

test('submit button with its own confirm attribute lets form validation run before asking (#371)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'htmx-2.0.11', 'fixture does not load htmx');
  await page.goto(origin + '/own-handler-fixture');
  await page.locator('#own-form input[name="note"]').fill('');
  await page.locator('#own-handler-btn').click();
  await expect(page.locator('dialog[data-oc-confirm-dialog]')).toBeHidden();
  expect(await page.evaluate(() => window.__handlerRuns)).toBe(0);
  expect(requests).toHaveLength(0);
});

// A form whose submit htmx delays (hx-trigger="submit delay:300ms") raises htmx:confirm after the
// click handler has returned, so a click-time "confirmed" mark cannot cover it: it must ask once.
test.describe('delayed htmx form with a confirm submit button (#371 follow-up)', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    await page.goto(origin + '/delayed-form-fixture?htmx=' + testInfo.project.metadata.htmxDir);
  });

  test('asks once per click, Cancel sends nothing, Confirm sends once', async ({ page }) => {
    const dlg = page.locator('dialog[data-oc-confirm-dialog]');
    await page.locator('#dform-btn').click();
    await expect(dlg).toBeVisible();
    await dlg.locator('.oc-confirm-dialog__cancel').click();
    await expect(dlg).toBeHidden();
    await page.waitForTimeout(700);
    await expect(dlg).toBeHidden();
    expect(requests).toHaveLength(0);

    await page.locator('#dform-btn').click();
    await dlg.locator('.oc-confirm-dialog__confirm').click();
    await expect.poll(() => requests.length).toBe(1);
    await page.waitForTimeout(500);
    await expect(dlg).toBeHidden();
    expect(requests).toHaveLength(1);
    expect(requests[0].body).toContain('op=purge');
  });

  test('a separate click after the first request went out asks again', async ({ page }) => {
    const dlg = page.locator('dialog[data-oc-confirm-dialog]');
    await page.locator('#dform-btn').click();
    await dlg.locator('.oc-confirm-dialog__confirm').click();
    await expect.poll(() => requests.length).toBe(1);
    await expect(dlg).toBeHidden();

    await page.locator('#dform-btn').click();
    await expect(dlg).toBeVisible();
    expect(requests).toHaveLength(1);
    await dlg.locator('.oc-confirm-dialog__cancel').click();
    await page.waitForTimeout(500);
    expect(requests).toHaveLength(1);
  });

  test('when the delayed request never comes, the next click still asks', async ({ page }) => {
    const dlg = page.locator('dialog[data-oc-confirm-dialog]');
    // Drop the first request before it is sent, as if the delayed submit never completed.
    await page.evaluate(() => {
      window.__dropNext = true;
      document.body.addEventListener('htmx:beforeRequest', function (e) {
        if (window.__dropNext) { window.__dropNext = false; e.preventDefault(); }
      });
    });
    await page.locator('#dform-btn').click();
    await dlg.locator('.oc-confirm-dialog__confirm').click();
    await page.waitForTimeout(700);
    expect(requests).toHaveLength(0);
    await expect(dlg).toBeHidden();

    await page.locator('#dform-btn').click();
    await expect(dlg).toBeVisible();
    expect(requests).toHaveLength(0);
    await dlg.locator('.oc-confirm-dialog__cancel').click();
  });

  test('when the form is removed during the delay, a fresh form still asks', async ({ page }) => {
    const dlg = page.locator('dialog[data-oc-confirm-dialog]');
    // htmx waits out the delay before it asks, so removing the form now means no question and
    // no request ever; nothing may be left behind that lets a later click through.
    await page.locator('#dform-btn').click();
    await page.evaluate(() => {
      document.getElementById('dform').remove();
      var forms = document.getElementById('forms');
      forms.appendChild(document.getElementById('dform-tpl').content.cloneNode(true));
      window.htmx.process(forms);
    });
    await page.waitForTimeout(700);
    await expect(dlg).toBeHidden();
    expect(requests).toHaveLength(0);
    await page.locator('#dform2-btn').click();
    await expect(dlg).toBeVisible();
    expect(requests).toHaveLength(0);
    await dlg.locator('.oc-confirm-dialog__cancel').click();
  });
});

// An undelayed htmx form: htmx raises no confirm for a click handler that calls preventDefault(),
// so the click-time question must run (#415).
test('undelayed htmx form: confirm button with its own click handler asks before the handler runs (#415)', async ({ page }, testInfo) => {
  await page.goto(origin + '/undelayed-own-handler-fixture?htmx=' + testInfo.project.metadata.htmxDir);
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');

  await page.locator('#uform-btn').click();
  await expect(dlg).toBeVisible();
  expect(await page.evaluate(() => window.__uRuns)).toBe(0);
  expect(requests).toHaveLength(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  await expect(dlg).toBeHidden();
  expect(await page.evaluate(() => window.__uRuns)).toBe(0);
  expect(requests).toHaveLength(0);

  await page.locator('#uform-btn').click();
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(dlg).toBeHidden();
  await expect.poll(() => requests.length).toBe(1);
  expect(await page.evaluate(() => window.__uRuns)).toBe(1);
});

test('elements carrying hx-* attributes still confirm when htmx is absent from the page', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'htmx-2.0.11', 'no-htmx check is htmx-independent');
  await page.goto(origin + '/no-htmx-fixture');
  const dlg = page.locator('dialog[data-oc-confirm-dialog]');

  // Button with hx-delete when htmx is absent
  await page.locator('#no-htmx-btn').click();
  await expect(dlg).toBeVisible();
  expect(await page.evaluate(() => window.__noHtmxBtnClicks)).toBe(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  expect(await page.evaluate(() => window.__noHtmxBtnClicks)).toBe(0);

  // Link with hx-get when htmx is absent
  await page.locator('#no-htmx-link').click();
  await expect(dlg).toBeVisible();
  expect(requests).toHaveLength(0);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
  expect(requests).toHaveLength(0);

  // Form with hx-post when htmx is absent
  await page.locator('#no-htmx-form-submit').click();
  await expect(dlg).toBeVisible();
  expect(requests).toHaveLength(0);
  await dlg.locator('.oc-confirm-dialog__confirm').click();
  await expect(page.locator('#landed')).toHaveText('op=offline');
  expect(requests).toHaveLength(1);
});

test('mobile 390x844 viewport fits within 100dvh with internal scroll and zero horizontal overflow', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'htmx-2.0.11', 'layout check is htmx-independent');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const longMsg = Array.from({ length: 40 }, (_, i) =>
      `Item ${i + 1}: Permanently delete archived corpus snapshot 2026-${String(i + 1).padStart(2, '0')}? This cannot be undone.`
    ).join(' ');
    window.__mobilePromise = window.OconecoConfirmDialog.confirm({
      title: 'Delete 40 snapshots',
      message: longMsg,
      confirmLabel: 'Delete all 40'
    });
  });

  const dlg = page.locator('dialog[data-oc-confirm-dialog]');
  await expect(dlg).toBeVisible();
  const metrics = await page.evaluate(() => {
    const d = document.querySelector('dialog[data-oc-confirm-dialog]');
    const body = d.querySelector('.oc-confirm-dialog__body');
    const r = d.getBoundingClientRect();
    return {
      dialogHeight: r.height,
      dialogWidth: r.width,
      viewportHeight: window.innerHeight,
      viewportWidth: window.innerWidth,
      bodyScrolls: body.scrollHeight > body.clientHeight,
      pageOverflowX: document.documentElement.scrollWidth > window.innerWidth
    };
  });
  expect(metrics.dialogHeight).toBeLessThanOrEqual(metrics.viewportHeight);
  expect(metrics.dialogWidth).toBeLessThanOrEqual(metrics.viewportWidth);
  expect(metrics.bodyScrolls).toBe(true);
  expect(metrics.pageOverflowX).toBe(false);
  await dlg.locator('.oc-confirm-dialog__cancel').click();
});

for (const theme of ALL_THEMES) {
  test(`contrast across themes (${theme}): >= 3:1 border, >= 7:1 text, >= 4.5:1 buttons and detail`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'htmx-2.0.11', 'theme contrast check is htmx-independent');
    await page.goto(origin + '/tests/js/fixtures/confirm-dialog.html?htmx=htmx-2&theme=' + theme);
    await page.locator('#hx-delete-btn').click();
    const dlg = page.locator('dialog[data-oc-confirm-dialog]');
    await expect(dlg).toBeVisible();

    const colors = await page.evaluate(() => {
      const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
      const d = document.querySelector('dialog[data-oc-confirm-dialog]');
      const csD = getComputedStyle(d);
      const csPage = getComputedStyle(document.body);
      const csHeader = getComputedStyle(d.querySelector('.oc-confirm-dialog__header'));
      const csTitle = getComputedStyle(d.querySelector('[data-confirm-title]'));
      const csBody = getComputedStyle(d.querySelector('.oc-confirm-dialog__body'));
      const csMsg = getComputedStyle(d.querySelector('[data-confirm-message]'));
      const csDetail = getComputedStyle(d.querySelector('[data-confirm-detail]'));
      const csCancel = getComputedStyle(d.querySelector('.oc-confirm-dialog__cancel'));
      const csConfirm = getComputedStyle(d.querySelector('.oc-confirm-dialog__confirm'));
      return {
        border: rgb(csD.borderTopColor),
        surface: rgb(csD.backgroundColor),
        page: rgb(csPage.backgroundColor),
        headerBg: rgb(csHeader.backgroundColor),
        titleFg: rgb(csTitle.color),
        titleWeight: parseInt(csTitle.fontWeight, 10),
        titleSize: parseFloat(csTitle.fontSize),
        bodyBg: rgb(csBody.backgroundColor),
        msgFg: rgb(csMsg.color),
        msgSize: parseFloat(csMsg.fontSize),
        detailFg: rgb(csDetail.color),
        cancelFg: rgb(csCancel.color),
        cancelBg: rgb(csCancel.backgroundColor),
        confirmFg: rgb(csConfirm.color),
        confirmBg: rgb(csConfirm.backgroundColor)
      };
    });

    expect(contrast(colors.border, colors.surface), `${theme} border vs surface`).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.border, colors.page), `${theme} border vs page`).toBeGreaterThanOrEqual(3);
    expect(contrast(colors.titleFg, colors.headerBg), `${theme} title vs header`).toBeGreaterThanOrEqual(4.5);
    expect(colors.titleWeight).toBeGreaterThanOrEqual(700);
    expect(colors.titleSize).toBeGreaterThanOrEqual(colors.msgSize * 1.1);
    expect(contrast(colors.msgFg, colors.bodyBg), `${theme} message vs body`).toBeGreaterThanOrEqual(7);
    expect(contrast(colors.detailFg, colors.bodyBg), `${theme} detail vs body`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.cancelFg, colors.cancelBg), `${theme} cancel button`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.confirmFg, colors.confirmBg), `${theme} confirm button`).toBeGreaterThanOrEqual(4.5);
  });
}
