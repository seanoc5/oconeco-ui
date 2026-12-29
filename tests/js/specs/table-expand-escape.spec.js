// Regression tests for oconeco-ui#331: Esc and F2 must not discard typed text in expanded rows.
// Covers all four confirmed paths on lazily loaded expanded rows (data-table-expand-lazy="true"):
//   1. F2 while typing in an input / textarea / select / contenteditable inside an expanded row.
//   2. Esc handled by an inner widget with event.preventDefault() (ui-field inline edit cancel,
//      classic omnibar, and Heuresis dialog omnibar) over an expanded lazy row.
//   3. Esc dismissing a suggestion list inside an expanded lazy row (both keymap-layered
//      table-search and a sayt-combobox-style listener that omits preventDefault/stopPropagation).
//   4. Esc in a plain <input>/<textarea> inside an expanded lazy row (first Esc blurs; dirty row
//      is never silently wiped; clean unfocused row still collapses on Esc).
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');

const ORIGIN = 'http://expand-esc.test';
const LIB = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const CSS = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/css');
const NM = path.resolve(__dirname, '../node_modules');
const read = (p) => fs.readFileSync(p);

function detailHtml(id) {
  return `<div class="lazy-form" data-row-detail="${id}">
  <input id="lazy-note-${id}" type="text" value="" placeholder="Note">
  <textarea id="lazy-body-${id}">initial</textarea>
  <select id="lazy-sel-${id}"><option value="a">A</option><option value="b">B</option></select>
  <div id="lazy-ce-${id}" contenteditable="true">editable</div>

  <div id="inline-field-${id}" data-inline-editing="false">
    <span id="inline-display-${id}">Original title</span>
    <input id="inline-input-${id}" type="text" value="Original title" class="hidden">
    <button id="inline-edit-btn-${id}" type="button">Edit</button>
  </div>

  <div id="sayt-wrap-${id}">
    <input id="sayt-input-${id}" type="text" value="">
    <ul id="sayt-list-${id}" class="hidden"><li>Suggestion A</li></ul>
  </div>

  <form id="picker-form-${id}">
    <div id="sayt-picker-${id}" class="sayt-combobox">
      <input id="sayt-picker-val-${id}" class="sayt-value" type="hidden" name="conceptId" value="42">
      <input id="sayt-picker-display-${id}" class="sayt-display" type="text" name="q" form="sayt-detached-form" value="Contract Law">
      <button id="sayt-picker-clear-${id}" class="sayt-clear" type="button">Clear</button>
    </div>
    <input id="other-form-box-${id}" type="text" name="other" form="other-real-form" value="orig">
    <input id="other-form-hidden-${id}" type="hidden" name="otherHidden" form="other-real-form" value="orig-h">
  </form>

  <div data-table-search data-table-search-url="/suggest">
    <input id="row-search-${id}" data-table-search-input type="text" role="combobox" aria-expanded="false">
    <div id="row-search-list-${id}" data-table-search-list role="listbox" hidden></div>
    <div data-table-search-status></div>
  </div>
</div>`;
}

function pageHtml({ heuresis = false } = {}) {
  const features = heuresis ? 'search ask jump heuresis' : 'search ask jump';
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>table-expand escape protection</title>
  <link rel="stylesheet" href="/css/themes.css">
  <link rel="stylesheet" href="/css/heuresis.css">
  <style>.hidden { display: none; }</style>
  <script src="/htmx.js"></script>
  <script src="/tinykeys.js"></script>
  <script src="/lib/keymap.js"></script>
</head>
<body>
  <div id="command-palette-anchor" style="position:relative">
    <span id="command-palette-mode-chip"></span><span id="command-palette-mode-live"></span>
    <input id="command-palette-input" type="text" data-omnibar-features="${features}" placeholder="Go to a page">
    <div id="command-palette-overlay" class="hidden">
      <ul id="command-palette-results"></ul>
      <p id="command-palette-empty" class="hidden">No matches</p>
      <p id="command-palette-status"></p>
    </div>
  </div>

  <form id="sayt-detached-form"></form>
  <form id="other-real-form"></form>
  <form id="outside-form">
    <div id="outside-picker" class="sayt-combobox">
      <input id="outside-val" class="sayt-value" type="hidden" name="conceptId" value="42">
      <input id="outside-display" class="sayt-display" type="text" name="q" form="sayt-detached-form" value="Contract Law">
    </div>
  </form>

  <table id="t" data-table-expand="kit" data-table-expand-lazy="true">
    <tbody>
      <tr id="t-row-1" tabindex="0">
        <td><button type="button" data-table-expand-toggle aria-expanded="false">&gt;</button> Row 1</td>
        <td id="cell-1">First item</td>
      </tr>
      <tr id="t-detail-row-1" class="hidden">
        <td colspan="2">
          <div id="t-detail-content-1" data-table-expand-content hx-get="/detail/1" hx-trigger="table-expand:load" hx-swap="innerHTML"></div>
        </td>
      </tr>
      <tr id="t-row-2" tabindex="0">
        <td><button type="button" data-table-expand-toggle aria-expanded="false">&gt;</button> Row 2</td>
        <td id="cell-2">Second item</td>
      </tr>
      <tr id="t-detail-row-2" class="hidden">
        <td colspan="2">
          <div id="t-detail-content-2" data-table-expand-content hx-get="/detail/2" hx-trigger="table-expand:load" hx-swap="innerHTML"></div>
        </td>
      </tr>
    </tbody>
  </table>

  <script src="/lib/working.js"></script>
  <script src="/lib/type-chip.js"></script>
  <script src="/lib/markdown-lite.js"></script>
  <script src="/lib/command-palette.js"></script>
  <script src="/lib/table-search.js"></script>
  <script src="/lib/table-expand.js"></script>
</body>
</html>`;
}

async function openFixture(page, testInfo, opts = {}) {
  const htmxDir = testInfo.project.metadata.htmxDir;
  await page.route(`${ORIGIN}/**`, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/htmx.js') {
      return route.fulfill({ contentType: 'text/javascript', body: read(path.join(NM, htmxDir, 'dist/htmx.js')) });
    }
    if (u.pathname === '/tinykeys.js') {
      return route.fulfill({ contentType: 'text/javascript', body: read(path.join(NM, 'tinykeys/dist/tinykeys.umd.js')) });
    }
    if (u.pathname.startsWith('/lib/')) {
      return route.fulfill({ contentType: 'text/javascript', body: read(path.join(LIB, path.basename(u.pathname))) });
    }
    if (u.pathname.startsWith('/css/')) {
      return route.fulfill({ contentType: 'text/css', body: read(path.join(CSS, path.basename(u.pathname))) });
    }
    if (u.pathname === '/api/nav/palette') {
      return route.fulfill({ json: { entries: [{ id: 'a', name: 'Home', route: '/home', summary: 'Home', sectionName: 'App' }], entityJump: false } });
    }
    if (u.pathname === '/api/nav/recent') {
      return route.fulfill({ json: [] });
    }
    if (u.pathname === '/suggest') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<div role="option" data-href="/item-1"><span data-suggest-title>Alpha result</span></div>',
      });
    }
    const detailMatch = u.pathname.match(/^\/detail\/(\d+)$/);
    if (detailMatch) {
      return route.fulfill({ contentType: 'text/html', body: detailHtml(detailMatch[1]) });
    }
    if (u.pathname === '/page') {
      return route.fulfill({ contentType: 'text/html', body: pageHtml(opts) });
    }
    return route.fulfill({ status: 404, body: '' });
  });

  await page.goto(`${ORIGIN}/page`);
  await expect(page.locator('#t-row-1')).toHaveAttribute('data-table-expand-bound', 'true');
}

async function expandLazyRow(page, id = 1) {
  await page.locator(`#t-row-${id} [data-table-expand-toggle]`).click();
  await expect(page.locator(`#t-detail-row-${id}`)).toBeVisible();
  await expect(page.locator(`#lazy-note-${id}`)).toBeVisible();
}

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

test.describe('Path 1: F2 while typing in an expanded lazy row', () => {
  test('F2 in input, textarea, select, and contenteditable keeps expanded lazy row and typed text intact', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    const note = page.locator('#lazy-note-1');
    await note.click();
    await note.fill('important note');
    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toBeVisible();
    await expect(note).toHaveValue('important note');
    await expect(note).toBeFocused();

    const body = page.locator('#lazy-body-1');
    await body.click();
    await body.fill('edited body');
    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(body).toHaveValue('edited body');

    const sel = page.locator('#lazy-sel-1');
    await sel.focus();
    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    const ce = page.locator('#lazy-ce-1');
    await ce.click();
    await page.keyboard.type(' more');
    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(ce).toContainText('more');
  });

  test('F2 still expands and collapses a clean row when focus is on the row itself', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#lazy-note-1')).toBeVisible();

    await page.locator('#t-row-1').focus();
    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });
});

test.describe('Path 2: Esc handled by inner widgets (inline field & omnibar)', () => {
  test('Esc in an inline edit field (ui-field pattern: preventDefault + popLayer without stopPropagation) leaves lazy row intact', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    // Wire a ui-field-style inline editor inside the lazily loaded row: pushes its own layer on
    // edit start, and on Escape calls preventDefault() + cancelEdit() (which pops its own layer)
    // WITHOUT calling stopPropagation().
    await page.evaluate(() => {
      const wrap = document.getElementById('inline-field-1');
      const display = document.getElementById('inline-display-1');
      const input = document.getElementById('inline-input-1');
      const btn = document.getElementById('inline-edit-btn-1');
      function cancelEdit() {
        input.value = input.defaultValue;
        input.classList.add('hidden');
        display.classList.remove('hidden');
        wrap.dataset.inlineEditing = 'false';
        window.keymap.popLayer('ui-field.title-1');
        btn.focus();
      }
      btn.addEventListener('click', () => {
        wrap.dataset.inlineEditing = 'true';
        display.classList.add('hidden');
        input.classList.remove('hidden');
        window.keymap.pushLayer('ui-field.title-1', cancelEdit);
        input.focus();
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          cancelEdit();
        }
      });
    });

    // Start inline edit, type unsaved text, press Escape: only the inline edit cancels.
    await page.locator('#inline-edit-btn-1').click();
    await expect(page.locator('#inline-input-1')).toBeFocused();
    await page.locator('#inline-input-1').fill('Draft title');
    await page.keyboard.press('Escape');

    await expect(page.locator('#inline-field-1')).toHaveAttribute('data-inline-editing', 'false');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#lazy-note-1')).toBeVisible();

    // Now unfocused from any typing target and clean: a second Esc collapses the row.
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('Esc closing the classic omnibar over an expanded lazy row leaves row and typed text intact', async ({ page }, testInfo) => {
    await openFixture(page, testInfo, { heuresis: false });
    await expandLazyRow(page, 1);

    const note = page.locator('#lazy-note-1');
    await note.click();
    await note.fill('unsaved behind omnibar');

    await page.keyboard.press('Control+k');
    await expect(page.locator('#command-palette-overlay')).not.toHaveClass(/\bhidden\b/);
    await expect(page.locator('#command-palette-input')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#command-palette-input')).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.locator('#command-palette-overlay')).toHaveClass(/\bhidden\b/);
    await expect(page.locator('#command-palette-input')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toBeVisible();
    await expect(note).toHaveValue('unsaved behind omnibar');
  });

  test('Esc closing the Heuresis omnibar over an expanded lazy row leaves row and typed text intact', async ({ page }, testInfo) => {
    await openFixture(page, testInfo, { heuresis: true });
    await expandLazyRow(page, 1);

    const note = page.locator('#lazy-note-1');
    await note.click();
    await note.fill('unsaved behind heuresis');

    await page.keyboard.press('Control+k');
    await expect(page.locator('#heuresis-dialog')).toHaveAttribute('open', '');

    await page.keyboard.press('Escape');
    await expect(page.locator('#heuresis-dialog')).not.toHaveAttribute('open', '');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toBeVisible();
    await expect(note).toHaveValue('unsaved behind heuresis');
  });

  test('Esc closing omnibar over a clean expanded lazy row leaves row open; next Esc collapses it once unfocused', async ({ page }, testInfo) => {
    await openFixture(page, testInfo, { heuresis: true });
    await expandLazyRow(page, 1);
    await page.locator('#t-row-1').focus();

    await page.keyboard.press('Control+k');
    await expect(page.locator('#heuresis-dialog')).toHaveAttribute('open', '');

    await page.keyboard.press('Escape');
    await expect(page.locator('#heuresis-dialog')).not.toHaveAttribute('open', '');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    // Focus returned to #t-row-1 (not typing, not dirty): next Esc collapses the row.
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });
});

test.describe('Path 3: Esc in a suggestion dropdown inside an expanded lazy row', () => {
  test('table-search suggestions unwind innermost-first: list -> input -> clean row', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    const search = page.locator('#row-search-1');
    await search.click();
    await search.pressSequentially('alpha', { delay: 10 });
    await expect(page.locator('#row-search-list-1')).toBeVisible();

    // 1st Esc: closes suggestion list, keeps text and focus in search box, keeps row open.
    await page.keyboard.press('Escape');
    await expect(page.locator('#row-search-list-1')).toBeHidden();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('alpha');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    // 2nd Esc: blurs search box, keeps row open and typed text intact.
    await page.keyboard.press('Escape');
    await expect(search).not.toBeFocused();
    await expect(search).toHaveValue('alpha');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    // Clear the search input so row is clean, blur, then Esc collapses the row.
    await search.fill('');
    await search.evaluate((el) => el.blur());
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('sayt-combobox pattern (hides dropdown on Esc without preventDefault/stopPropagation) leaves lazy row and typed text intact', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    // Reproduce CorpusMinder's sayt-combobox.js:138-142: hides dropdown on Escape without calling
    // event.preventDefault() or stopPropagation() and without pushing a keymap layer.
    await page.evaluate(() => {
      const input = document.getElementById('sayt-input-1');
      const list = document.getElementById('sayt-list-1');
      input.addEventListener('input', () => { list.classList.remove('hidden'); });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
          list.classList.add('hidden');
        }
      });
    });

    const sayt = page.locator('#sayt-input-1');
    await sayt.click();
    await sayt.pressSequentially('tag', { delay: 10 });
    await expect(page.locator('#sayt-list-1')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#sayt-list-1')).toBeHidden();
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(sayt).toBeVisible();
    await expect(sayt).toHaveValue('tag');
  });
});

test.describe('Path 4: Esc in plain inputs inside an expanded lazy row & dirty-row protection', () => {
  test('Esc in a clean plain input blurs first, then a second Esc collapses the row', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    const note = page.locator('#lazy-note-1');
    await note.focus();
    await expect(note).toBeFocused();

    // 1st Esc: blurs the input without collapsing or wiping lazy innerHTML.
    await page.keyboard.press('Escape');
    await expect(note).not.toBeFocused();
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toBeVisible();

    // 2nd Esc: unfocused and clean -> collapses and clears lazy innerHTML.
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
    expect(await page.locator('#t-detail-content-1').innerHTML()).toBe('');
  });

  test('dirty input inside a lazy row never has its innerHTML silently wiped by Esc, e, or F2', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    await page.evaluate(() => {
      window.__blocked = [];
      document.addEventListener('table:collapse-blocked', (e) => window.__blocked.push(e.detail));
    });

    const note = page.locator('#lazy-note-1');
    await note.click();
    await note.fill('unsaved draft');

    // 1st Esc blurs the field, keeping row open and text intact.
    await page.keyboard.press('Escape');
    await expect(note).not.toBeFocused();
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toHaveValue('unsaved draft');

    // 2nd Esc while unfocused but STILL dirty must NOT collapse or wipe innerHTML, and announces why.
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toBeVisible();
    await expect(note).toHaveValue('unsaved draft');
    expect(await page.evaluate(() => window.__blocked.length)).toBeGreaterThanOrEqual(1);
    await expect(page.locator('[data-table-expand-status][role="status"][aria-live="polite"]')).toContainText(/unsaved/i);

    // Focusing the row and pressing e or F2 while dirty must NOT silently wipe either.
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('e');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toHaveValue('unsaved draft');

    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toHaveValue('unsaved draft');

    // Once saved (defaultValue synced) or cleared back to default, Esc collapses cleanly.
    await note.evaluate((el) => { el.defaultValue = el.value; });
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('Esc collapses an expanded lazy row immediately when focus is on the row itself and nothing is dirty', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.locator('#t-row-1').focus();

    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
    await expect(page.locator('#t-row-1')).toBeFocused();
  });

  test('dirty textarea, select, and contenteditable block silent Esc collapse; toggle close preserves dirty lazy row until another row opens', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    // Dirty textarea blocks Esc collapse when unfocused.
    const body = page.locator('#lazy-body-1');
    await body.click();
    await body.fill('changed body');
    await page.keyboard.press('Escape'); // blur
    await page.keyboard.press('Escape'); // blocked (dirty)
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(body).toHaveValue('changed body');

    // Revert textarea; dirty select blocks Esc collapse.
    await body.fill('initial');
    const sel = page.locator('#lazy-sel-1');
    await sel.selectOption('b');
    await sel.evaluate((el) => el.blur());
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    // Revert select; dirty contenteditable blocks Esc collapse.
    await sel.selectOption('a');
    const ce = page.locator('#lazy-ce-1');
    await ce.click();
    await page.keyboard.type(' edited');
    await page.keyboard.press('Escape'); // blur
    await page.keyboard.press('Escape'); // blocked (dirty)
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    // Explicitly collapsing row 1 via its toggle button hides it without wiping dirty lazy DOM;
    // reopening row 1 restores the unsaved text, while expanding row 2 clears row 1 so two lazy
    // detail fragments never coexist.
    await page.locator('#t-row-1 [data-table-expand-toggle]').click();
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
    await page.locator('#t-row-1 [data-table-expand-toggle]').click();
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(ce).toContainText('edited');

    await expandLazyRow(page, 2);
    expect(await page.locator('#t-detail-content-1').innerHTML()).toBe('');
  });

  test('JS-populated field that the user never edited does not falsely block Esc collapse', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    // Simulate a widget script (e.g. date picker or reinitSaytComboboxes / setValue) populating
    // value programmatically after lazy load without user input or picker events.
    await page.evaluate(() => {
      document.getElementById('lazy-note-1').value = 'auto-populated by widget';
      document.getElementById('sayt-picker-val-1').value = '77';
      document.getElementById('sayt-picker-display-1').value = 'Programmatic Value';
    });
    await page.locator('#t-row-1').focus();

    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('prefilled picker cleared via sayt:clear (no input/change event) blocks Esc, e, and F2 collapse', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    await page.evaluate(() => {
      window.__blocked = [];
      document.addEventListener('table:collapse-blocked', (e) => window.__blocked.push(e.detail));
      // Mirror sayt-combobox.js clear(): mutates hidden + display values directly and dispatches
      // only a bubbling sayt:clear CustomEvent on the combobox container.
      const wrap = document.getElementById('sayt-picker-1');
      document.getElementById('sayt-picker-clear-1').addEventListener('click', () => {
        document.getElementById('sayt-picker-val-1').value = '';
        document.getElementById('sayt-picker-display-1').value = '';
        wrap.dispatchEvent(new CustomEvent('sayt:clear', { bubbles: true }));
      });
    });

    await page.locator('#sayt-picker-clear-1').click();
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('');
    await expect(page.locator('#sayt-picker-display-1')).toHaveValue('');

    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('');
    expect(await page.evaluate(() => window.__blocked.length)).toBeGreaterThanOrEqual(1);
    await expect(page.locator('[data-table-expand-status][role="status"][aria-live="polite"]')).toContainText(/unsaved/i);

    await page.locator('#t-row-1').focus();
    await page.keyboard.press('e');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('');

    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('');
  });

  test('prefilled picker changed via sayt:select (no input/change event) blocks Esc, e, and F2 collapse', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    // Mirror sayt-combobox.js _selectItem(): mutates hidden + display values directly and
    // dispatches only a bubbling sayt:select on the container (even when display text is unchanged
    // and only the hidden id differs).
    await page.evaluate(() => {
      const wrap = document.getElementById('sayt-picker-1');
      document.getElementById('sayt-picker-val-1').value = '99';
      document.getElementById('sayt-picker-display-1').value = 'Tax Law';
      wrap.dispatchEvent(new CustomEvent('sayt:select', {
        detail: { id: '99', label: 'Tax Law' },
        bubbles: true,
      }));
    });

    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('99');
    await expect(page.locator('#sayt-picker-display-1')).toHaveValue('Tax Law');

    await page.keyboard.press('e');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('99');

    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('99');

    // Same-label pick where only the hidden value differs still counts as dirty.
    await page.evaluate(() => {
      const wrap = document.getElementById('sayt-picker-1');
      document.getElementById('sayt-picker-val-1').value = '100';
      document.getElementById('sayt-picker-display-1').value = 'Contract Law';
      wrap.dispatchEvent(new CustomEvent('sayt:select', {
        detail: { id: '100', label: 'Contract Law' },
        bubbles: true,
      }));
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    // Reverting to the original prefilled value allows Esc to collapse cleanly.
    await page.evaluate(() => {
      const wrap = document.getElementById('sayt-picker-1');
      document.getElementById('sayt-picker-val-1').value = '42';
      document.getElementById('sayt-picker-display-1').value = 'Contract Law';
      wrap.dispatchEvent(new CustomEvent('sayt:select', {
        detail: { id: '42', label: 'Contract Law' },
        bubbles: true,
      }));
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('custom widget dispatching bubbling change on a hidden input blocks Esc, e, and F2 collapse', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    await page.evaluate(() => {
      const hidden = document.getElementById('sayt-picker-val-1');
      hidden.value = '88';
      hidden.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('88');

    await page.keyboard.press('e');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    await page.keyboard.press('F2');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
  });

  test('opening ? help <dialog> over a dirty expanded lazy row and pressing Escape closes only the dialog (oconeco-ui#334)', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    const note = page.locator('#lazy-note-1');
    await note.click();
    await note.fill('keep this draft');
    // Move focus to the row so Shift+? opens the shortcut help <dialog>.
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Shift+?');
    await expect(page.locator('#keymap-help-overlay')).toBeVisible();

    // Escape closes the native <dialog> without collapsing the expanded row or wiping typed text.
    await page.keyboard.press('Escape');
    await expect(page.locator('#keymap-help-overlay')).toBeHidden();
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toHaveValue('keep this draft');
  });

  // issue #356 case 1: a save that does not swap the form (hx-swap="none") must be able to say
  // "this row is saved" so the changed picker stops locking Esc / e / F2.
  test('table-expand:saved re-baselines a changed picker after a save that does not swap the form', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    await page.evaluate(() => {
      document.getElementById('sayt-picker-val-1').value = '99';
      document.getElementById('sayt-picker-display-1').value = 'Tax Law';
      document.getElementById('sayt-picker-1').dispatchEvent(new CustomEvent('sayt:select', {
        detail: { id: '99', label: 'Tax Law' }, bubbles: true,
      }));
    });
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    // The page saved (no swap), syncs the text field's default to what it sent, and announces it.
    await page.evaluate(() => {
      document.getElementById('sayt-picker-display-1').defaultValue = 'Tax Law';
      document.getElementById('picker-form-1').dispatchEvent(new CustomEvent('table-expand:saved', { bubbles: true }));
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();

    // The new value is the baseline: editing again from it still counts as unsaved.
    await expandLazyRow(page, 1);
    await page.evaluate(() => {
      document.getElementById('sayt-picker-val-1').value = '7';
      document.getElementById('sayt-picker-1').dispatchEvent(new CustomEvent('sayt:select', { detail: { id: '7' }, bubbles: true }));
    });
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
  });

  // Snapshot of a form as the page takes it in htmx:beforeRequest; `savedWith` sends it with the signal.
  const snapOf = (page, id = 'picker-form-1') => page.evaluate((i) => { window.__snap = window.tableExpand.snapshot(document.getElementById(i)); }, id);
  const savedWith = (page, id = 'picker-form-1') => page.evaluate((i) => {
    document.getElementById(i).dispatchEvent(new CustomEvent('table-expand:saved', { bubbles: true, detail: { snapshot: window.__snap } }));
  }, id);
  // issue #356 (coordinator test): text typed while a save ran must survive the saved signal.
  test('table-expand:saved keeps newer typed text marked as edited (defaultValue = what the save sent)', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    const note = page.locator('#lazy-note-1');
    await note.fill('first text plus newer unsaved words');
    await page.locator('#t-row-1').focus();
    await page.evaluate(() => {
      const n = document.getElementById('lazy-note-1');
      n.defaultValue = 'first text';
      n.dispatchEvent(new CustomEvent('table-expand:saved', { bubbles: true }));
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(note).toHaveValue('first text plus newer unsaved words');

    // A snapshot says the same without the page touching defaultValue.
    await page.evaluate(() => {
      const n = document.getElementById('lazy-note-1');
      n.defaultValue = '';
      n.setAttribute('name', 'note');
      n.value = 'first text';
      const snap = window.tableExpand.snapshot(n.closest('.lazy-form'));
      n.value = 'first text plus newer unsaved words';
      n.dispatchEvent(new CustomEvent('table-expand:saved', { bubbles: true, detail: { snapshot: snap } }));
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    // Once the field holds exactly what was saved, the row is clean.
    await page.evaluate(() => {
      const n = document.getElementById('lazy-note-1');
      n.value = 'first text';
      n.dispatchEvent(new CustomEvent('table-expand:saved', { bubbles: true, detail: { snapshot: window.tableExpand.snapshot(n.closest('.lazy-form')) } }));
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('table-expand:saved with a snapshot keeps a picker changed after the save was sent marked as edited', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    const pick = (id) => page.evaluate((v) => {
      document.getElementById('sayt-picker-val-1').value = v;
      document.getElementById('sayt-picker-1').dispatchEvent(new CustomEvent('sayt:select', { detail: { id: v }, bubbles: true }));
    }, id);
    await pick('99');
    await snapOf(page);
    // The save sent 99; the user then picked 100 before the response arrived.
    await pick('100');
    await page.locator('#t-row-1').focus();
    await savedWith(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    // Back to the saved value: clean.
    await pick('99');
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  // issue #356 case 1: the display box has no name, but sayt:select marks it edited too.
  for (const typeFirst of [false, true]) {
    test(`table-expand:saved with a snapshot unlocks a saved picker whose unnamed display box changed (typed first: ${typeFirst})`, async ({ page }, testInfo) => {
      await openFixture(page, testInfo);
      await expandLazyRow(page, 1);
      // Other widgets render a display box with no name and no form.
      await page.evaluate(() => {
        const d = document.getElementById('sayt-picker-display-1');
        d.removeAttribute('name');
        d.removeAttribute('form');
      });

      if (typeFirst) await page.locator('#sayt-picker-display-1').fill('Tax');
      await page.evaluate(() => {
        document.getElementById('sayt-picker-val-1').value = '99';
        document.getElementById('sayt-picker-display-1').value = 'Tax Law';
        document.getElementById('sayt-picker-1').dispatchEvent(new CustomEvent('sayt:select', { detail: { id: '99' }, bubbles: true }));
      });
      await snapOf(page);
      await page.locator('#t-row-1').focus();
      await savedWith(page);
      // A reset after the signal must land on the saved pair, not the old one.
      await page.evaluate(() => document.getElementById('picker-form-1').reset());
      await expect(page.locator('#sayt-picker-val-1')).toHaveValue('99');
      await expect(page.locator('#sayt-picker-display-1')).toHaveValue('Tax Law');
      await page.locator('#t-row-1').focus();
      await page.keyboard.press('Escape');
      await expect(page.locator('#t-detail-row-1')).toBeHidden();
    });
  }

  test('table-expand:saved fired on the main data row unlocks its detail row', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    await page.evaluate(() => {
      document.getElementById('sayt-picker-val-1').value = '99';
      document.getElementById('sayt-picker-1').dispatchEvent(new CustomEvent('sayt:select', { detail: { id: '99' }, bubbles: true }));
    });
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    await page.evaluate(() => {
      document.getElementById('t-row-1').dispatchEvent(new CustomEvent('table-expand:saved', { bubbles: true }));
    });
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  // issue #356 case 2: native reset does not restore hidden inputs, so the guard restores them.
  test('native form reset puts a changed picker back to its loaded value and the row counts as clean', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);

    await page.evaluate(() => {
      document.getElementById('sayt-picker-val-1').value = '99';
      document.getElementById('sayt-picker-display-1').value = 'Tax Law';
      document.getElementById('sayt-picker-1').dispatchEvent(new CustomEvent('sayt:select', {
        detail: { id: '99', label: 'Tax Law' }, bubbles: true,
      }));
    });
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();

    await page.evaluate(() => document.getElementById('picker-form-1').reset());
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('42');
    await expect(page.locator('#sayt-picker-display-1')).toHaveValue('Contract Law');
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  // issue #356 round 5: CorpusMinder's display box is named and owned by a detached form, so the
  // browser does not reset it; the guard must, or the box shows one choice while the id holds another.
  test('reset before any save puts the hidden id and the detached display box back to 42 / Contract Law', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.evaluate(() => {
      document.getElementById('sayt-picker-val-1').value = '99';
      document.getElementById('sayt-picker-display-1').value = 'Tax Law';
      document.getElementById('sayt-picker-1').dispatchEvent(new CustomEvent('sayt:select', { detail: { id: '99' }, bubbles: true }));
    });
    await page.evaluate(() => document.getElementById('picker-form-1').reset());
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('42');
    await expect(page.locator('#sayt-picker-display-1')).toHaveValue('Contract Law');
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('reset after a snapshot save keeps the saved pair 99 / Tax Law', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.evaluate(() => {
      document.getElementById('sayt-picker-val-1').value = '99';
      document.getElementById('sayt-picker-display-1').value = 'Tax Law';
      document.getElementById('sayt-picker-1').dispatchEvent(new CustomEvent('sayt:select', { detail: { id: '99' }, bubbles: true }));
    });
    await snapOf(page);
    await page.locator('#t-row-1').focus();
    await savedWith(page);
    await page.evaluate(() => document.getElementById('picker-form-1').reset());
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('99');
    await expect(page.locator('#sayt-picker-display-1')).toHaveValue('Tax Law');
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  // issue #356 round 6: a form outside any expandable table resets exactly as the browser does.
  test('reset of a form outside an expandable table leaves the hidden id and the detached box as the browser does', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await page.evaluate(() => {
      document.getElementById('outside-val').value = '99';
      document.getElementById('outside-display').value = 'Tax Law';
      document.getElementById('outside-form').reset();
    });
    await expect(page.locator('#outside-val')).toHaveValue('99');
    await expect(page.locator('#outside-display')).toHaveValue('Tax Law');
  });

  test('reset of a picker form keeps an edit in a control that belongs to another real form', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.locator('#other-form-box-1').fill('my edit');
    await page.evaluate(() => document.getElementById('picker-form-1').reset());
    await expect(page.locator('#other-form-box-1')).toHaveValue('my edit');
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
  });

  // issue #356 round 7: a control owned by another form was not saved with this form.
  test('saved with a snapshot of this form keeps the row open when a control of another form was edited', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.locator('#other-form-box-1').fill('my edit');
    await snapOf(page);
    await savedWith(page);
    await expect(page.locator('#other-form-box-1')).toHaveValue('my edit');
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
  });

  test('reset of a picker form leaves a hidden input owned by another form at its value', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.evaluate(() => { document.getElementById('other-form-hidden-1').value = 'changed'; });
    await page.evaluate(() => document.getElementById('picker-form-1').reset());
    await expect(page.locator('#other-form-hidden-1')).toHaveValue('changed');
  });

  test('saved without a snapshot, then reset, keeps the pair 99 / Tax Law', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.evaluate(() => {
      document.getElementById('sayt-picker-val-1').value = '99';
      document.getElementById('sayt-picker-display-1').value = 'Tax Law';
      document.getElementById('sayt-picker-1').dispatchEvent(new CustomEvent('sayt:select', { detail: { id: '99' }, bubbles: true }));
      document.getElementById('picker-form-1').dispatchEvent(new CustomEvent('table-expand:saved', { bubbles: true }));
      document.getElementById('picker-form-1').reset();
    });
    await expect(page.locator('#sayt-picker-val-1')).toHaveValue('99');
    await expect(page.locator('#sayt-picker-display-1')).toHaveValue('Tax Law');
  });

  // issue #356 (comment): after Esc blurs a field, focus returns to the edited row so j continues from it.
  test('Escape out of a field returns focus to its row so j continues from there; j with nothing focused lands on row 1', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);

    // Nothing ever focused: j lands on the first row.
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('j');
    await expect(page.locator('#t-row-1')).toBeFocused();

    await page.keyboard.press('j');
    await expect(page.locator('#t-row-2')).toBeFocused();
    await page.locator('#t-row-2 [data-table-expand-toggle]').click();
    await expect(page.locator('#lazy-note-2')).toBeVisible();
    await page.locator('#lazy-note-2').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-row-2')).toBeFocused();
    await expect(page.locator('#t-detail-row-2')).toBeVisible();

    await page.keyboard.press('k');
    await expect(page.locator('#t-row-1')).toBeFocused();
  });

  // issue #356 round 2: the saved signal must never change what the user sees.
  const addControls = (page) => page.evaluate(() => {
    document.getElementById('picker-form-1').insertAdjacentHTML('beforeend', `
      <input type="checkbox" id="cb-alerts" name="alerts" value="on" checked>
      <input type="checkbox" id="cb-locked" name="locked" value="on" checked disabled>
      <input type="checkbox" id="cb-tag-a" name="tag" value="a" checked>
      <input type="checkbox" id="cb-tag-b" name="tag" value="b" checked>
      <input type="checkbox" id="cb-new" name="newbox" value="y">`);
  });
  const ticked = (page) => page.evaluate(() => ['alerts', 'locked', 'tag-a', 'tag-b'].map((k) => document.getElementById('cb-' + k).checked));

  test('table-expand:saved with a snapshot that omits a checkbox leaves every untouched box ticked', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await addControls(page);
    await page.evaluate(() => {
      const form = document.getElementById('picker-form-1');
      window.__snap = new Map([[form.querySelector('[name=conceptId]'), '42']]);
    });
    await savedWith(page);
    expect(await ticked(page)).toEqual([true, true, true, true]);
  });

  test('table-expand:saved snapshot leaves disabled and repeated-name boxes ticked and skips disabled ones', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await addControls(page);
    await snapOf(page);
    expect(await page.evaluate(() => window.__snap.has(document.getElementById('cb-locked')))).toBe(false);
    await savedWith(page);
    expect(await ticked(page)).toEqual([true, true, true, true]);
  });

  test('table-expand:saved with a snapshot: a box the user ticked and saved unlocks the row', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await addControls(page);
    await page.locator('#cb-new').check();
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await snapOf(page);
    await savedWith(page);
    expect(await ticked(page)).toEqual([true, true, true, true]);
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('table-expand:saved: a box changed again after the save was sent keeps the row open', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await addControls(page);
    await page.locator('#cb-new').check();
    await snapOf(page);
    await page.locator('#cb-new').uncheck();
    await savedWith(page);
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#cb-new')).not.toBeChecked();
  });

  test('table-expand:saved: a box the user unticked and saved unlocks the row without ticking anything', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await addControls(page);
    await page.locator('#cb-alerts').uncheck();
    await snapOf(page);
    await savedWith(page);
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('table-expand:saved keeps the visible value of untouched text fields and selects whose saved value differs', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.evaluate(() => {
      document.getElementById('picker-form-1').insertAdjacentHTML('beforeend', `
        <input id="txt-x" name="txt" type="text" value="original">
        <textarea id="ta-x" name="ta">orig area</textarea>
        <select id="sel-x" name="sel"><option value="1" selected>One</option><option value="2">Two</option></select>
        <select id="msel-x" name="msel" multiple><option value="1" selected>One</option><option value="2">Two</option></select>`);
    });
    // A snapshot that holds different states than the controls show now (as if the user reverted).
    await page.evaluate(() => {
      const g = (i) => document.getElementById(i);
      window.__snap = new Map([
        [g('txt-x'), 'other'], [g('ta-x'), 'other area'],
        [g('sel-x'), [g('sel-x').options[1]]], [g('msel-x'), [g('msel-x').options[1]]],
      ]);
    });
    await savedWith(page);
    const state = await page.evaluate(() => ({
      txt: document.getElementById('txt-x').value,
      ta: document.getElementById('ta-x').value,
      sel: document.getElementById('sel-x').value,
      msel: Array.from(document.getElementById('msel-x').selectedOptions).map((o) => o.value),
    }));
    expect(state).toEqual({ txt: 'original', ta: 'orig area', sel: '1', msel: ['1'] });
    // Untouched, so the row is still clean.
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });
  // issue #356 round 3: states are matched by element, never by name.
  test('snapshot: a hidden input before a checkbox of the same name does not throw', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    const out = await page.evaluate(() => {
      const form = document.getElementById('picker-form-1');
      form.insertAdjacentHTML('beforeend', '<input type="hidden" name="active" value="false"><input id="cb-act" type="checkbox" name="active" value="true" checked>');
      try { const m = window.tableExpand.snapshot(form); return { n: m.size, cb: m.get(document.getElementById('cb-act')) }; } catch (e) { return { err: String(e) }; }
    });
    // hidden id, display box (unnamed, still counted), hidden "active", checkbox
    expect(out).toEqual({ n: 4, cb: true });
  });

  test('table-expand:saved: two same-named text and hidden fields keep their own values after form.reset()', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.evaluate(() => {
      document.getElementById('picker-form-1').insertAdjacentHTML('beforeend', `
        <input id="em-a" name="email" type="text" value="a@x"><input id="em-b" name="email" type="text" value="b@x">
        <input id="id-a" name="ids" type="hidden" value="1"><input id="id-b" name="ids" type="hidden" value="2">`);
    });
    await snapOf(page);
    await savedWith(page);
    await page.evaluate(() => document.getElementById('picker-form-1').reset());
    const v = await page.evaluate(() => ['em-a', 'em-b', 'id-a', 'id-b'].map((i) => document.getElementById(i).value));
    expect(v).toEqual(['a@x', 'b@x', '1', '2']);
  });

  test('table-expand:saved: editing the second of two same-named fields and saving unlocks the row', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.evaluate(() => {
      document.getElementById('picker-form-1').insertAdjacentHTML('beforeend',
        '<input id="em-a" name="email" type="text" value="a@x"><input id="em-b" name="email" type="text" value="b@x">');
    });
    await page.locator('#em-b').fill('new@x');
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await snapOf(page);
    await savedWith(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeHidden();
  });

  test('table-expand:saved from form A leaves the edited mark of a same-named box in form B', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    await page.evaluate(() => {
      document.getElementById('picker-form-1').insertAdjacentHTML('afterend',
        '<form id="form-b"><input id="cb-b" type="checkbox" name="active" value="on"></form>');
      document.getElementById('picker-form-1').insertAdjacentHTML('beforeend', '<input id="cb-a" type="checkbox" name="active" value="on">');
    });
    await page.locator('#cb-a').check();
    await page.locator('#cb-b').check();
    await snapOf(page); // form A only
    await savedWith(page);
    await page.locator('#t-row-1').focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('#t-detail-row-1')).toBeVisible();
    await expect(page.locator('#cb-b')).toBeChecked();
  });

  test('snapshot skips controls inside a disabled fieldset', async ({ page }, testInfo) => {
    await openFixture(page, testInfo);
    await expandLazyRow(page, 1);
    const has = await page.evaluate(() => {
      const form = document.getElementById('picker-form-1');
      form.insertAdjacentHTML('beforeend', '<fieldset disabled><input id="fs-in" name="fs" type="text" value="x"></fieldset>');
      return window.tableExpand.snapshot(form).has(document.getElementById('fs-in'));
    });
    expect(has).toBe(false);
  });
});
