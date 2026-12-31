const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const path = require('path');

// Covers forms.css, form-validate.js, dirty-guard.js and save-status.js (oconeco-ui#262, UI policy section 6
// "Forms and autosave certainty"): 2-col desktop / 1-col mobile grid, validate on blur and submit, the error summary
// only for 2+ failures, the dirty-leave guard, and the Saving / Saved / Failed-Retry status transitions.
// Needs a server for the autosave PATCH, so it serves the repo root plus /submit and /save.

const ROOT = path.join(__dirname, '..', '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
let server;
let origin;
let hits;
let bodies;
let hangs;

function field(id, mode, value) {
  const hide = mode === 'ok' ? ' data-save-status-hide="1200"' : '';
  return `<div id="f-${id}" class="ui-field" data-autosave>
    <input id="${id}" name="${id}" value="${value}" class="ui-control" hx-patch="/save?mode=${mode}&amp;id=${id}"
           hx-trigger="change" hx-target="#f-${id}" hx-swap="outerHTML">
    <span id="${id}-save-status" class="ui-save-status" data-save-status data-state="idle" role="status" aria-live="polite"${hide}></span></div>`;
}

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/hang') { hangs = (hangs || 0) + 1; return; } // a submit that never answers: the user presses Stop
    if (url.pathname === '/submit') { res.setHeader('Content-Type', 'text/html'); res.end('<!doctype html><title>done</title>done'); return; }
    if (url.pathname === '/save') {
      const mode = url.searchParams.get('mode');
      const id = url.searchParams.get('id') || 'name';
      hits = (hits || 0) + 1;
      const n = hits;
      let body = '';
      req.on('data', (c) => { body += c; });
      const reply = () => {
        bodies.push(body);
        res.setHeader('Content-Type', 'text/html');
        if (mode === 'fail' || (mode === 'flaky' && n === 1)) { res.statusCode = 500; res.end('boom'); return; }
        if (mode === 'invalid') { res.statusCode = 422; res.end(field(id, 'invalid', 'bad') + '<div class="ui-error">must not be bad</div>'); return; }
        res.end(field(id, mode === 'flaky' ? 'ok' : mode, 'saved'));
      };
      const ms = Number(url.searchParams.get('ms') || 0);
      req.on('end', () => { if (ms > 0) setTimeout(reply, ms).unref(); else reply(); });
      return;
    }
    const file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; res.end('nf'); return; }
    res.setHeader('Content-Type', TYPES[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = 'http://127.0.0.1:' + server.address().port;
});
test.afterAll(() => { server.closeAllConnections(); server.close(); });

let pageErrors;
test.beforeEach(({ page }) => {
  hits = 0;
  hangs = 0;
  bodies = [];
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => { expect(pageErrors).toEqual([]); });

const url = (name, testInfo) => `${origin}/tests/js/fixtures/${name}?htmx=${testInfo.project.metadata.htmxDir}`;

test.describe('layout', () => {
  test('two columns on desktop, one on a phone, wide fields span both', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto(url('forms.html', testInfo));
    const cols = () => page.$eval('#grid', (g) => getComputedStyle(g).gridTemplateColumns.trim().split(/\s+/).length);
    expect(await cols()).toBe(2);
    const w = await page.$eval('#grid', (g) => g.getBoundingClientRect().width);
    const wide = await page.$eval('#notes-wrap', (e) => e.getBoundingClientRect().width);
    expect(wide).toBeGreaterThan(w - 2);
    const { name, email } = await page.evaluate(() => ({
      name: document.getElementById('name').getBoundingClientRect().top,
      email: document.getElementById('email').getBoundingClientRect().top,
    }));
    expect(Math.abs(name - email)).toBeLessThan(2);

    await page.setViewportSize({ width: 390, height: 800 });
    expect(await cols()).toBe(1);
    const tops = await page.evaluate(() => ['name', 'email'].map((i) => document.getElementById(i).getBoundingClientRect().top));
    expect(tops[1]).toBeGreaterThan(tops[0] + 10);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe('validation rhythm', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1100, height: 800 });
    await page.goto(url('forms.html', testInfo));
  });

  test('blur validates one field and shows inline error text, no summary', async ({ page }) => {
    await expect(page.locator('#name-error')).toHaveCount(0);
    await page.focus('#name');
    await page.focus('#email');
    const err = page.locator('#name-error');
    await expect(err).toBeVisible();
    await expect(err).toHaveClass(/text-bad/);
    await expect(err).not.toHaveText('');
    await expect(page.locator('#name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#name')).toHaveAttribute('aria-describedby', 'name-error');
    // the other field has not been visited, so it shows nothing yet
    await expect(page.locator('#email-error')).toHaveCount(0);
    await expect(page.locator('[data-form-summary]')).toBeHidden();
  });

  test('the error clears as soon as the value is fixed, without another blur', async ({ page }) => {
    await page.focus('#name');
    await page.focus('#email');
    await expect(page.locator('#name-error')).toBeVisible();
    await page.fill('#name', 'Acme');
    await expect(page.locator('#name-error')).toHaveCount(0);
    await expect(page.locator('#name')).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('submit with ONE failing field: inline error, focus on it, no summary banner', async ({ page }) => {
    await page.fill('#name', 'Acme');          // email is the only failure
    await page.click('#go');
    await expect(page.locator('#email-error')).toBeVisible();
    await expect(page.locator('#email')).toBeFocused();
    await expect(page.locator('[data-form-summary]')).toBeHidden();
    expect(page.url()).toContain('forms.html'); // the submit was stopped
  });

  test('submit with TWO failing fields shows the summary with a jump link per field', async ({ page }) => {
    await page.fill('#age', '5');              // name, email and age all fail: 3
    await page.click('#go');
    const summary = page.locator('[data-form-summary]');
    await expect(summary).toBeVisible();
    await expect(summary.locator('[data-form-summary-title]')).toHaveText('3 fields need attention');
    await expect(summary.locator('a')).toHaveCount(3);
    await expect(page.locator('#age-error')).toHaveText('Must be 18 or older');
    await expect(page.locator('#name')).toBeFocused();
    // a jump link moves focus to its field
    await summary.locator('a', { hasText: 'Email' }).click();
    await expect(page.locator('#email')).toBeFocused();
    // fixing everything down to one failure hides the banner on the next submit
    await page.fill('#name', 'Acme');
    await page.fill('#age', '30');
    await page.click('#go');
    await expect(summary).toBeHidden();
    await expect(page.locator('#email-error')).toBeVisible();
  });

  test('a required radio group is ONE field: one error, no banner, error clears on choosing', async ({ page }) => {
    await page.evaluate(() => document.querySelectorAll('input[name=kind]').forEach((r) => { r.required = true; }));
    await page.fill('#name', 'Acme');
    await page.fill('#email', 'a@b.co');
    await page.click('#go');
    await expect(page.locator('[data-form-error]')).toHaveCount(1);
    await expect(page.locator('[data-form-summary]')).toBeHidden();
    await expect(page.locator('#kind-a')).toBeFocused();
    await page.check('#kind-b');
    await expect(page.locator('[data-form-error]')).toHaveCount(0);
  });

  test('a required radio group whose first radio is disabled is still validated', async ({ page }) => {
    await page.evaluate(() => {
      document.querySelectorAll('input[name=kind]').forEach((r) => { r.required = true; });
      document.getElementById('kind-a').disabled = true;
    });
    await page.fill('#name', 'Acme');
    await page.fill('#email', 'a@b.co');
    const browserSays = await page.evaluate(() => document.getElementById('kind-b').checkValidity());
    expect(browserSays).toBe(false);
    expect(await page.evaluate(() => window.formValidate.validateForm(document.getElementById('f')))).toBe(false);
    await expect(page.locator('[data-form-error]')).toHaveCount(1);
    await page.check('#kind-b');
    await expect(page.locator('[data-form-error]')).toHaveCount(0);
  });

  test('a valid form submits', async ({ page }) => {
    await page.fill('#name', 'Acme');
    await page.fill('#email', 'a@b.co');
    await Promise.all([page.waitForURL('**/submit'), page.click('#go')]);
  });
});

test.describe('dirty-leave guard', () => {
  const beforeUnloadPrevented = (page) => page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });

  test.beforeEach(async ({ page }, testInfo) => {
    await page.goto(url('forms.html', testInfo));
  });

  test('clean form does not warn; an edited one does; typing the value back is clean again', async ({ page }) => {
    expect(await beforeUnloadPrevented(page)).toBe(false);
    await page.fill('#notes', 'x');
    await expect(page.locator('#f')).toHaveAttribute('data-dirty', 'true');
    expect(await beforeUnloadPrevented(page)).toBe(true);
    await page.fill('#notes', '');
    await expect(page.locator('#f')).not.toHaveAttribute('data-dirty', 'true');
    expect(await beforeUnloadPrevented(page)).toBe(false);
  });

  test('data-dirty-ignore controls never count; reset restores clean', async ({ page }) => {
    await page.fill('#q', 'search');
    expect(await beforeUnloadPrevented(page)).toBe(false);
    await page.fill('#notes', 'x');
    await page.click('#rst');
    await expect(page.locator('#f')).not.toHaveAttribute('data-dirty', 'true');
    expect(await beforeUnloadPrevented(page)).toBe(false);
  });

  test('leaving a dirty page raises the browser leave prompt', async ({ page }) => {
    const types = [];
    page.on('dialog', (d) => { types.push(d.type()); d.dismiss(); });
    await page.fill('#notes', 'x');
    await page.click('#away', { noWaitAfter: true });
    await expect.poll(() => types).toContain('beforeunload');
    expect(page.url()).toContain('forms.html');
  });

  test('submitting clears the guard: no prompt on the way out', async ({ page }) => {
    const types = [];
    page.on('dialog', (d) => { types.push(d.type()); d.accept(); });
    await page.fill('#name', 'Acme');
    await page.fill('#email', 'a@b.co');
    await Promise.all([page.waitForURL('**/submit'), page.click('#go')]);
    expect(types).toEqual([]);
  });

  // Real browser behaviour (issue #428): a native submit, the browser's own Stop, and a real leave with the
  // browser's own beforeunload prompt. Name and email are required, so fill them or form-validate stops the submit.
  const fillValid = async (page) => {
    await page.fill('#name', 'Acme');
    await page.fill('#email', 'a@b.co');
    await page.fill('#notes', 'x');
  };

  // The browser's Stop button (Chrome DevTools protocol Page.stopLoading; Firefox has no equivalent here).
  const stopLoading = async (page) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Page.stopLoading');
  };

  test('real Stop: pressing Stop on a native submit and leaving without typing again still warns', async ({ page }) => {
    const types = [];
    page.on('dialog', (d) => { types.push(d.type()); d.dismiss(); });
    await fillValid(page);
    await page.evaluate(() => document.getElementById('f').setAttribute('action', '/hang'));
    await page.click('#go', { noWaitAfter: true });
    await expect.poll(() => hangs).toBe(1);
    expect(types).toEqual([]);                       // the submit's own leave is free
    await stopLoading(page);
    await page.click('#away', { noWaitAfter: true });
    await expect.poll(() => types).toContain('beforeunload');
    expect(page.url()).toContain('forms.html');
  });

  test('real Stop: typing again after Stop keeps the form dirty', async ({ page }) => {
    await fillValid(page);
    await page.evaluate(() => document.getElementById('f').setAttribute('action', '/hang'));
    await page.click('#go', { noWaitAfter: true });
    await expect.poll(() => hangs).toBe(1);
    await stopLoading(page);
    await page.fill('#notes', 'xy');
    await expect(page.locator('#f')).toHaveAttribute('data-dirty', 'true');
  });

  test('real save, then Back: the restored form does not warn about changes that were already sent', async ({ page }) => {
    const types = [];
    page.on('dialog', (d) => { types.push(d.type()); d.dismiss(); });
    await fillValid(page);
    await Promise.all([page.waitForURL('**/submit'), page.click('#go')]);
    await page.goBack();
    await page.waitForURL('**/forms.html**');
    await expect(page.locator('#f')).toBeVisible();
    // Whether the browser kept the page in its back/forward cache or reloaded it and restored the typed values
    // depends on the browser, so check what the user sees: no warning, no dirty mark.
    expect(await page.evaluate(() => window.dirtyGuard.anyDirty())).toBe(false);
    await expect(page.locator('#f')).not.toHaveAttribute('data-dirty', 'true');
    await page.click('#away');
    await page.waitForURL('**/forms-away.html');
    expect(types).toEqual([]);
  });

  test('a form with fields named id and target still counts as sent after a save and Back', async ({ page }) => {
    const types = [];
    page.on('dialog', (d) => { types.push(d.type()); d.dismiss(); });
    await page.evaluate(() => {
      const f = document.getElementById('f');
      f.insertAdjacentHTML('afterbegin', '<input type="hidden" name="id" value="5"><input type="hidden" name="target" value="_blank">');
    });
    await fillValid(page);
    await Promise.all([page.waitForURL('**/submit'), page.click('#go')]);
    await page.goBack();
    await expect(page.locator('#f')).toBeVisible();
    expect(await page.evaluate(() => window.dirtyGuard.anyDirty())).toBe(false);
    await page.click('#away');
    await page.waitForURL('**/forms-away.html');
    expect(types).toEqual([]);
  });

  test('real save, Back, then a new edit warns again', async ({ page }) => {
    await fillValid(page);
    await Promise.all([page.waitForURL('**/submit'), page.click('#go')]);
    await page.goBack();
    await expect(page.locator('#f')).toBeVisible();
    await page.fill('#notes', 'changed after coming back');
    expect(await page.evaluate(() => window.dirtyGuard.anyDirty())).toBe(true);
  });

  // Synthetic events for the pieces a headless browser cannot always produce (it may keep the back/forward
  // cache switched off). A synthetic submit has no navigation behind it, so it models a native submit.
  const fakeSubmit = async (page) => {
    await fillValid(page);
    await page.evaluate(() => {
      document.getElementById('f').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  };
  const pagehide = (page) => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  const pageshow = (page) => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));

  test('the submit uses up its mark at its own beforeunload; the next leave warns', async ({ page }) => {
    await fakeSubmit(page);
    expect(await beforeUnloadPrevented(page)).toBe(false);   // the submit's own leave
    expect(await beforeUnloadPrevented(page)).toBe(true);    // stopped, then leaving again
  });

  test('after a stopped submit, the next edit brings the leave warning back', async ({ page }) => {
    await fakeSubmit(page);
    await page.fill('#notes', 'xy');
    expect(await beforeUnloadPrevented(page)).toBe(true);
  });

  test('a cached page restored after the submit really left (pagehide) is clean: the edits were sent', async ({ page }) => {
    await fakeSubmit(page);
    expect(await beforeUnloadPrevented(page)).toBe(false);
    await pagehide(page);
    await pageshow(page);
    expect(await beforeUnloadPrevented(page)).toBe(false);
    await expect(page.locator('#f')).not.toHaveAttribute('data-dirty', 'true');
    await page.fill('#notes', 'later edit');                 // and it still guards new edits
    expect(await beforeUnloadPrevented(page)).toBe(true);
  });

  test('a restored page whose submit never left (no pagehide) keeps warning', async ({ page }) => {
    await fakeSubmit(page);
    expect(await beforeUnloadPrevented(page)).toBe(false);
    await pageshow(page);
    expect(await beforeUnloadPrevented(page)).toBe(true);
  });

  test('a submit that opens in another tab does not turn the leave warning off', async ({ page }) => {
    await page.evaluate(() => document.getElementById('f').setAttribute('target', '_blank'));
    await fakeSubmit(page);
    expect(await beforeUnloadPrevented(page)).toBe(true);
  });

  test('a dirty form with target=_top saves with no prompt', async ({ page }) => {
    await page.evaluate(() => document.getElementById('f').setAttribute('target', '_top'));
    await fakeSubmit(page);
    expect(await beforeUnloadPrevented(page)).toBe(false);
  });

  // Navigating the top or parent window unloads every frame inside it, so a framed form still leaves its page.
  for (const t of ['_top', '_parent']) {
    test(`a dirty form inside an iframe with target=${t} saves with no prompt`, async ({ page }, testInfo) => {
      await page.goto(`${origin}/tests/js/fixtures/forms-away.html`);
      await page.evaluate((src) => { document.body.innerHTML = `<iframe id="fr" src="${src}" width="900" height="700"></iframe>`; }, url('forms.html', testInfo));
      const frame = await (await page.waitForSelector('#fr')).contentFrame();
      await frame.waitForSelector('#f');
      expect(await frame.evaluate(() => window.top !== window)).toBe(true);
      await frame.evaluate((tt) => document.getElementById('f').setAttribute('target', tt), t);
      await frame.fill('#name', 'Acme');
      await frame.fill('#email', 'a@b.co');
      await frame.fill('#notes', 'x');
      await frame.evaluate(() => {
        document.getElementById('f').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      const prevented = await frame.evaluate(() => {
        const e = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(e);
        return e.defaultPrevented;
      });
      expect(prevented).toBe(false);
    });
  }

  test('target is compared case-insensitively: _TOP saves with no prompt', async ({ page }) => {
    await page.evaluate(() => document.getElementById('f').setAttribute('target', '_TOP'));
    await fakeSubmit(page);
    expect(await beforeUnloadPrevented(page)).toBe(false);
  });

  test('a submit button formtarget=_blank overrides a form target=_self and keeps the warning', async ({ page }) => {
    await page.evaluate(() => {
      document.getElementById('f').setAttribute('target', '_self');
      document.getElementById('go').setAttribute('formtarget', '_blank');
    });
    await fillValid(page);
    await page.evaluate(() => {
      const f = document.getElementById('f');
      f.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true, submitter: document.getElementById('go') }));
    });
    expect(await beforeUnloadPrevented(page)).toBe(true);
  });

  test('an invalid submit does not clear the guard', async ({ page }) => {
    await page.fill('#notes', 'x');
    await page.click('#go');                 // name and email missing: stopped by form-validate
    expect(await beforeUnloadPrevented(page)).toBe(true);
  });

  test('a boosted htmx link asks before dropping edits, and not when the form is clean', async ({ page }) => {
    const seen = [];
    page.on('dialog', (d) => { seen.push(d.type()); d.dismiss(); });
    await page.click('#boosted');                    // clean: no dialog, boosted swap happens
    await expect(page.locator('#f')).toHaveCount(0);
    expect(seen).toEqual([]);
  });

  test('a boosted htmx link on a dirty form raises one confirm; dismissing keeps the page', async ({ page }) => {
    const seen = [];
    page.on('dialog', (d) => { seen.push(d.type()); d.dismiss(); });
    await page.fill('#notes', 'x');
    await page.click('#boosted');
    await expect.poll(() => seen).toEqual(['confirm']);
    await expect(page.locator('#f')).toHaveCount(1);
    await expect(page.locator('#notes')).toHaveValue('x');
  });

  // A guarded form that saves through htmx and stays on the page (hx-swap none), answered after `ms`.
  const addSlowForm = (page, mode, ms) => page.evaluate(([m, t]) => {
    const f = document.createElement('form');
    f.id = 'slow';
    f.setAttribute('data-dirty-guard', '');
    f.setAttribute('hx-post', '/save?mode=' + m + '&id=slow&ms=' + t);
    f.setAttribute('hx-swap', 'none');
    f.innerHTML = '<input id="s1" name="s1" value="a"><input id="s2" name="s2" value=""><button id="sgo" type="submit">Save</button>';
    document.body.appendChild(f);
    window.htmx.process(f);
    window.dirtyGuard.markClean(f);
  }, [mode, ms]);

  test('text typed during a slow save stays dirty after the save succeeds', async ({ page }) => {
    await addSlowForm(page, 'ok', 500);
    await page.fill('#s1', 'b');
    await page.click('#sgo');
    await page.fill('#s2', 'typed while saving');
    expect(await beforeUnloadPrevented(page)).toBe(true);        // during the save: differs from what was sent
    await expect.poll(() => page.evaluate(() => window.dirtyGuard.isDirty(document.getElementById('slow'))), { timeout: 3000 }).toBe(true);
    await page.waitForTimeout(800);                                // save has finished
    expect(bodies.length).toBe(1);
    expect(await beforeUnloadPrevented(page)).toBe(true);
    // the sent value is the new baseline: undoing the in-flight typing is clean, and so is a field that was saved
    await page.fill('#s2', '');
    expect(await beforeUnloadPrevented(page)).toBe(false);
  });

  test('a save cancelled by another beforeRequest listener leaves the form dirty and the leave warning on', async ({ page }) => {
    await addSlowForm(page, 'ok', 200);
    await page.evaluate(() => {
      document.addEventListener('htmx:beforeRequest', (e) => { if (e.detail.elt.id === 'slow') e.preventDefault(); });
    });
    await page.fill('#s1', 'b');
    await page.click('#sgo');
    await page.waitForTimeout(400);
    expect(bodies.length).toBe(0);                                 // nothing was sent
    await expect(page.locator('#slow')).toHaveAttribute('data-dirty', 'true');
    expect(await page.evaluate(() => window.dirtyGuard.isDirty(document.getElementById('slow')))).toBe(true);
    expect(await beforeUnloadPrevented(page)).toBe(true);          // the unsaved edit still warns
  });

  test('a slow save with no typing during it ends clean; a failed one keeps the old baseline', async ({ page }) => {
    await addSlowForm(page, 'ok', 300);
    await page.fill('#s1', 'b');
    await page.click('#sgo');
    expect(await beforeUnloadPrevented(page)).toBe(false);        // exactly what was sent
    await page.waitForTimeout(600);
    expect(await beforeUnloadPrevented(page)).toBe(false);
    await page.evaluate(() => document.getElementById('slow').remove());
    await addSlowForm(page, 'fail', 200);
    await page.fill('#s1', 'c');
    await page.click('#sgo');
    await page.waitForTimeout(500);
    expect(await beforeUnloadPrevented(page)).toBe(true);         // failed: still unsaved
  });

  test('data-dirty-start marks a server-returned form dirty until it is saved or markClean is called', async ({ page }) => {
    await page.evaluate(() => {
      const f = document.createElement('form');
      f.id = 'again';
      f.setAttribute('data-dirty-guard', '');
      f.setAttribute('data-dirty-start', '');
      f.innerHTML = '<input id="a1" name="a1" value="rejected value"><div class="ui-error">server said no</div>';
      document.body.appendChild(f);
      window.htmx.process(f);
      document.dispatchEvent(new CustomEvent('htmx:load', { detail: {} }));
    });
    expect(await page.evaluate(() => window.dirtyGuard.isDirty(document.getElementById('again')))).toBe(true);
    await expect(page.locator('#again')).toHaveAttribute('data-dirty', 'true');
    await page.evaluate(() => window.dirtyGuard.markClean(document.getElementById('again')));
    expect(await page.evaluate(() => window.dirtyGuard.isDirty(document.getElementById('again')))).toBe(false);
  });

  test('markClean takes a new baseline', async ({ page }) => {
    await page.fill('#notes', 'x');
    await page.evaluate(() => window.dirtyGuard.markClean(document.getElementById('f')));
    expect(await beforeUnloadPrevented(page)).toBe(false);
  });
});

test.describe('save status', () => {
  const slot = (page, id = 'name') => page.locator(`#${id}-save-status`);

  test.beforeEach(async ({ page }, testInfo) => {
    await page.goto(url('save-status.html', testInfo));
  });

  test('wrappers are marked so the panel error card stays out of the way', async ({ page }) => {
    await expect(page.locator('#f-name')).toHaveAttribute('data-no-error-card', '');
  });

  test('Saving…, then Saved, then back to empty', async ({ page }) => {
    await page.evaluate(() => document.getElementById('name').setAttribute('hx-patch', '/save?mode=ok&id=name&ms=300'));
    await page.evaluate(() => window.htmx.process(document.getElementById('name')));
    await page.fill('#name', 'Acme');
    await page.press('#name', 'Tab');
    await expect(slot(page)).toHaveAttribute('data-state', 'saving');
    await expect(slot(page)).toHaveText('Saving…');
    await expect(slot(page)).toHaveAttribute('aria-live', 'polite');
    await expect(slot(page)).toHaveAttribute('data-state', 'saved');
    await expect(slot(page)).toContainText('Saved');
    await expect(slot(page)).toHaveAttribute('data-state', 'idle', { timeout: 3000 });
    await expect(slot(page)).toHaveText('');
  });

  test('a failed save shows Save failed with Retry; Retry replays it and ends Saved', async ({ page }) => {
    await page.fill('#other', 'Acme');
    await page.press('#other', 'Tab');
    await expect(slot(page, 'other')).toHaveAttribute('data-state', 'failed');
    await expect(slot(page, 'other')).toContainText('Save failed');
    const retry = slot(page, 'other').getByRole('button', { name: 'Retry' });
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(slot(page, 'other')).toHaveAttribute('data-state', 'saved');
    expect(hits).toBe(2);
    // Retry resends the same value, not an empty request
    expect(bodies[0]).toContain('other=Acme');
    expect(bodies[1]).toContain('other=Acme');
  });

  test('a 422 says Not saved and offers no Retry', async ({ page }) => {
    await page.evaluate(() => document.getElementById('name').setAttribute('hx-patch', '/save?mode=invalid&id=name'));
    await page.evaluate(() => window.htmx.process(document.getElementById('name')));
    await page.fill('#name', 'bad');
    await page.press('#name', 'Tab');
    await expect(slot(page)).toHaveAttribute('data-state', 'invalid');
    await expect(slot(page)).toContainText('Not saved');
    await expect(slot(page).getByRole('button')).toHaveCount(0);
  });

  const addPair = (page) => page.evaluate(() => {
    const w = document.createElement('div');
    w.id = 'pair';
    w.className = 'ui-field';
    w.setAttribute('data-autosave', '');
    w.innerHTML = '<input id="fa" name="fa" hx-patch="/save?mode=ok&id=fa&ms=100" hx-trigger="change" hx-swap="none">'
      + '<input id="fb" name="fb" hx-patch="/save?mode=fail&id=fb&ms=900" hx-trigger="change" hx-swap="none">'
      + '<span id="pair-save-status" data-save-status data-state="idle" role="status" aria-live="polite"></span>';
    document.body.appendChild(w);
    window.htmx.process(w);
  });

  test('Saved is not shown while another save in the same region is still running, and a later success keeps the failure', async ({ page }) => {
    await addPair(page);
    await page.fill('#fa', '1');
    await page.fill('#fb', '2');
    await page.dispatchEvent('#fa', 'change');
    await page.dispatchEvent('#fb', 'change');
    const states = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 600) {
      states.push(await slot(page, 'pair').getAttribute('data-state'));
      await page.waitForTimeout(40);
    }
    expect(states).not.toContain('saved');
    await expect(slot(page, 'pair')).toHaveAttribute('data-state', 'failed', { timeout: 3000 });
    // a later success of the OTHER field must not hide the earlier failure
    await page.fill('#fa', '3');
    await page.dispatchEvent('#fa', 'change');
    await page.waitForTimeout(500);
    await expect(slot(page, 'pair')).toHaveAttribute('data-state', 'failed');
    await expect(slot(page, 'pair')).toContainText('Save failed');
  });

  const sharedHtml = (id, a, b) => `<div id="${id}" class="ui-field" data-autosave>`
    + `<input id="${a}" name="${a}" hx-patch="/save?mode=ok&id=${a}" hx-trigger="change" hx-target="#${id}" hx-swap="outerHTML">`
    + `<input id="${b}" name="${b}" hx-patch="/save?mode=flaky&id=${b}" hx-trigger="change" hx-target="#${id}" hx-swap="outerHTML">`
    + `<span id="${id}-save-status" data-save-status data-state="idle" role="status" aria-live="polite" data-save-status-hide="60000"></span></div>`;

  test('a different record reusing a wrapper id does not inherit the old failure or its Retry', async ({ page }) => {
    await page.route('**/save?mode=ok&id=fc*', (route) => route.fulfill({ contentType: 'text/html', body: sharedHtml('rec', 'fc', 'fd') }));
    await page.route('**/save?mode=flaky&id=fb*', (route) => route.fulfill({ status: 500, body: 'boom' }));
    await page.evaluate((h) => { document.body.insertAdjacentHTML('beforeend', h); window.htmx.process(document.getElementById('rec')); },
      sharedHtml('rec', 'fa', 'fb'));
    await page.fill('#fb', '2');
    await page.dispatchEvent('#fb', 'change');
    await expect(slot(page, 'rec')).toHaveAttribute('data-state', 'failed');
    // record 2 arrives under the same wrapper id, with different fields and endpoints
    await page.evaluate((h) => {
      const old = document.getElementById('rec');
      old.insertAdjacentHTML('afterend', h);
      old.remove();
      window.htmx.process(document.getElementById('rec'));
    }, sharedHtml('rec', 'fc', 'fd'));
    await page.fill('#fc', '3');
    await page.dispatchEvent('#fc', 'change');
    await expect(slot(page, 'rec')).toHaveAttribute('data-state', 'saved');
    await expect(slot(page, 'rec').getByRole('button')).toHaveCount(0);
  });

  // A 500 must read "Save failed" with a working Retry whatever the sending element looks like.
  const failThenOk = async (page, glob) => {
    let n = 0;
    await page.route(glob, (route) => (++n === 1
      ? route.fulfill({ status: 500, body: 'boom' })
      : route.fulfill({ contentType: 'text/html', body: '' })));
  };
  const addWrapper = (page, id, inner) => page.evaluate(({ id, inner }) => {
    const w = document.createElement('div');
    w.id = id;
    w.setAttribute('data-autosave', '');
    w.innerHTML = inner + `<span id="${id}-save-status" data-save-status data-state="idle" role="status" aria-live="polite" data-save-status-hide="60000"></span>`;
    document.body.appendChild(w);
    window.htmx.process(w);
  }, { id, inner });
  const expectFailThenSaved = async (page, id) => {
    await expect(slot(page, id)).toHaveAttribute('data-state', 'failed');
    await expect(slot(page, id)).toContainText('Save failed');
    await slot(page, id).getByRole('button', { name: 'Retry' }).click();
    await expect(slot(page, id)).toHaveAttribute('data-state', 'saved');
  };

  test('a 500 on an element with no name or id still shows Save failed, and Retry reaches Saved', async ({ page }) => {
    await failThenOk(page, '**/save?mode=ok&id=anon*');
    await addWrapper(page, 'anon', '<input hx-patch="/save?mode=ok&id=anon" hx-trigger="change" hx-swap="none">');
    await page.dispatchEvent('#anon input', 'change');
    await expectFailThenSaved(page, 'anon');
  });

  test('a 500 on a path rewritten in htmx:configRequest still shows Save failed, and Retry reaches Saved', async ({ page }) => {
    await failThenOk(page, '**/save?mode=ok&id=cr2*');
    await page.evaluate(() => document.addEventListener('htmx:configRequest', (e) => {
      if (e.detail.elt.id === 'cr') e.detail.path = '/save?mode=ok&id=cr2';
    }));
    await addWrapper(page, 'crw', '<input id="cr" name="cr" hx-patch="/save?mode=ok&id=cr" hx-trigger="change" hx-swap="none">');
    await page.dispatchEvent('#cr', 'change');
    await expectFailThenSaved(page, 'crw');
  });

  test('a 500 on a checkbox with a same-name hidden input before it still shows Save failed, and Retry reaches Saved', async ({ page }) => {
    await failThenOk(page, '**/save?mode=ok&id=cb*');
    await addWrapper(page, 'cbw', '<input type="hidden" name="cb" value="0">'
      + '<input id="cb" type="checkbox" name="cb" value="1" hx-patch="/save?mode=ok&id=cb" hx-trigger="change" hx-swap="none">');
    await page.check('#cb');
    await expectFailThenSaved(page, 'cbw');
  });

  // The wrapper stays put and the swap happens inside it, so the failed input is detached while its wrapper lives on.
  const innerHtml = (id, name, mode) => `<div id="${id}-in"><input id="${id}-i" name="${name}" hx-patch="/save?mode=${mode}&id=${name}" hx-trigger="change" hx-target="#${id}-in" hx-swap="outerHTML"></div>`;

  test('a 422 that swaps the field inside a wrapper that stays, then a corrected save, reads Saved', async ({ page }) => {
    let n = 0;
    await page.route('**/save?mode=ok&id=iv*', (route) => (++n === 1
      ? route.fulfill({ status: 422, contentType: 'text/html', body: innerHtml('iw', 'iv', 'ok') })
      : route.fulfill({ contentType: 'text/html', body: innerHtml('iw', 'iv', 'ok') })));
    // htmx does not swap a 422 by default; the app does (the field is re-rendered with its message)
    await page.evaluate(() => document.addEventListener('htmx:beforeSwap', (e) => { if (e.detail.xhr.status === 422) e.detail.shouldSwap = true; }));
    await addWrapper(page, 'iw', innerHtml('iw', 'iv', 'ok'));
    await page.fill('#iw-i', 'bad');
    await page.dispatchEvent('#iw-i', 'change');
    await expect(slot(page, 'iw')).toHaveAttribute('data-state', 'invalid');
    await expect(slot(page, 'iw')).toContainText('Not saved');
    // wait until the swap has really replaced the input (htmx 2 settles after afterRequest)
    await page.waitForFunction(() => !document.querySelector('#iw .htmx-swapping, #iw .htmx-settling, #iw .htmx-request'));
    await page.fill('#iw-i', 'good');
    await page.dispatchEvent('#iw-i', 'change');
    await expect(slot(page, 'iw')).toHaveAttribute('data-state', 'saved');
  });

  test('a 500, then a sibling save swaps the failed input out, and Retry still ends Saved', async ({ page }) => {
    let n = 0;
    await page.route('**/save?mode=ok&id=sb*', (route) => (++n === 1
      ? route.fulfill({ status: 500, body: 'boom' })
      : route.fulfill({ contentType: 'text/html', body: '' })));
    await page.route('**/save?mode=ok&id=sa*', (route) => route.fulfill({ contentType: 'text/html',
      body: '<div id="sw-b"><input id="sb" name="sb" hx-patch="/save?mode=ok&id=sb" hx-trigger="change" hx-swap="none"></div>' }));
    await addWrapper(page, 'sw', '<div id="sw-b"><input id="sb" name="sb" hx-patch="/save?mode=ok&id=sb" hx-trigger="change" hx-swap="none"></div>'
      + '<input id="sa" name="sa" hx-patch="/save?mode=ok&id=sa" hx-trigger="change" hx-target="#sw-b" hx-swap="outerHTML">');
    await page.dispatchEvent('#sb', 'change');
    await expect(slot(page, 'sw')).toHaveAttribute('data-state', 'failed');
    await page.dispatchEvent('#sa', 'change');
    await expect(page.locator('#sb')).toHaveCount(1);
    await expect(slot(page, 'sw')).toHaveAttribute('data-state', 'failed');
    await slot(page, 'sw').getByRole('button', { name: 'Retry' }).click();
    await expect(slot(page, 'sw')).toHaveAttribute('data-state', 'saved');
  });

  // Reversed order: the field that fails comes AFTER the sibling whose save swaps it out.
  const revFields = (p) => `<input id="${p}a" name="${p}a" hx-patch="/save?mode=ok&id=${p}a" hx-trigger="change" hx-target="#${p}-b" hx-swap="outerHTML">`
    + `<div id="${p}-b"><input id="${p}b" name="${p}b" hx-patch="/save?mode=ok&id=${p}b" hx-trigger="change" hx-swap="none"></div>`;
  const revSetup = async (page, p, bStatuses) => {
    const hits = { a: 0, b: 0 };
    await page.route(`**/save?mode=ok&id=${p}b*`, (route) => {
      const status = bStatuses[Math.min(hits.b++, bStatuses.length - 1)];
      return route.fulfill(status === 200 ? { contentType: 'text/html', body: '' } : { status, body: 'boom' });
    });
    await page.route(`**/save?mode=ok&id=${p}a*`, (route) => { hits.a++; return route.fulfill({ contentType: 'text/html',
      body: `<div id="${p}-b"><input id="${p}b" name="${p}b" hx-patch="/save?mode=ok&id=${p}b" hx-trigger="change" hx-swap="none"></div>` }); });
    await addWrapper(page, p + 'w', revFields(p));
    await page.dispatchEvent(`#${p}b`, 'change');
    await expect(slot(page, p + 'w')).toHaveAttribute('data-state', 'failed');
    await page.dispatchEvent(`#${p}a`, 'change');
    await expect.poll(() => hits.a).toBe(1);
    await page.waitForFunction((q) => !document.querySelector(`#${q}w .htmx-swapping, #${q}w .htmx-settling, #${q}w .htmx-request`), p);
    await expect(slot(page, p + 'w')).toHaveAttribute('data-state', 'failed');
    return hits;
  };

  test('reversed order: Retry resends the failed field (not the first field in the wrapper) and ends Saved', async ({ page }) => {
    const hits = await revSetup(page, 'rv', [500, 200]);
    await slot(page, 'rvw').getByRole('button', { name: 'Retry' }).click();
    await expect(slot(page, 'rvw')).toHaveAttribute('data-state', 'saved');
    expect(hits.b).toBe(2);
    expect(hits.a).toBe(1);
  });

  test('a detached failed field with no name or id keeps its failure when a sibling saves', async ({ page }) => {
    const bare = (p) => `<div id="${p}-b"><input hx-patch="/save?mode=ok&id=${p}n" hx-trigger="change" hx-swap="none"></div>`;
    await page.route('**/save?mode=ok&id=nnn*', (route) => route.fulfill({ status: 500, body: 'boom' }));
    await page.route('**/save?mode=ok&id=nna*', (route) => route.fulfill({ contentType: 'text/html', body: bare('nn') }));
    await addWrapper(page, 'nnw', '<input id="nna" name="nna" hx-patch="/save?mode=ok&id=nna" hx-trigger="change" hx-target="#nn-b" hx-swap="outerHTML">' + bare('nn'));
    await page.dispatchEvent('#nn-b input', 'change');
    await expect(slot(page, 'nnw')).toHaveAttribute('data-state', 'failed');
    // the first sibling save swaps the failed field out; the failure is only at risk on the sibling's NEXT save
    const settled = () => page.waitForFunction(() => !document.querySelector('#nnw .htmx-swapping, #nnw .htmx-settling, #nnw .htmx-request'));
    await page.dispatchEvent('#nna', 'change');
    await settled();
    await page.dispatchEvent('#nna', 'change');
    await settled();
    await expect(slot(page, 'nnw')).toHaveAttribute('data-state', 'failed');
    await expect(slot(page, 'nnw').getByRole('button', { name: 'Retry' })).toBeVisible();
  });

  test('Retry from a replacement field that fails again stays Save failed; a second Retry reaches Saved', async ({ page }) => {
    const hits = await revSetup(page, 'rf', [500, 500, 200]);
    await slot(page, 'rfw').getByRole('button', { name: 'Retry' }).click();
    await expect.poll(() => hits.b).toBe(2);
    await expect(slot(page, 'rfw')).toHaveAttribute('data-state', 'failed');
    await slot(page, 'rfw').getByRole('button', { name: 'Retry' }).click();
    await expect.poll(() => hits.b).toBe(3);
    await expect(slot(page, 'rfw')).toHaveAttribute('data-state', 'saved');
  });

  test('a request cancelled by another beforeRequest listener does not leave Saving… stuck', async ({ page }) => {
    await page.evaluate(() => {
      document.addEventListener('htmx:beforeRequest', (e) => { if (e.detail.elt.id === 'name') e.preventDefault(); });
    });
    await page.fill('#name', 'Acme');
    await page.press('#name', 'Tab');
    await page.waitForTimeout(300);
    await expect(slot(page)).toHaveAttribute('data-state', 'idle');
    expect(hits).toBe(0);
    // and a later real save still reads Saved, not Saving
    await page.fill('#other', 'x');
    await page.press('#other', 'Tab');
    await expect(slot(page, 'other')).toHaveAttribute('data-state', 'failed');
  });

  test('set() drives the same states for a save that does not use htmx', async ({ page }) => {
    const s = await page.evaluate(() => {
      const el = document.getElementById('name-save-status');
      const out = [];
      let retried = 0;
      window.saveStatus.set(el, 'saving'); out.push([el.dataset.state, el.textContent]);
      window.saveStatus.set(el, 'failed', { onRetry: () => { retried++; } });
      out.push([el.dataset.state, el.textContent]);
      el.querySelector('button').click();
      window.saveStatus.set(el, 'saved', { hideMs: 10000 }); out.push([el.dataset.state, el.textContent]);
      return { out, retried };
    });
    expect(s.out[0]).toEqual(['saving', 'Saving…']);
    expect(s.out[1][0]).toBe('failed');
    expect(s.out[1][1]).toContain('Retry');
    expect(s.out[2][0]).toBe('saved');
    expect(s.retried).toBe(1);
  });
});
