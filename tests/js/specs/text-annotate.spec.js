const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { fixtureUrl } = require('./helpers');

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

// Loads the fixture and records every htmx.ajax call text-annotate.js makes instead of sending it.
async function setup(page, testInfo) {
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto(fixtureUrl('text-annotate.html', testInfo));
  await page.evaluate(() => {
    window.__posts = [];
    window.htmx.ajax = (verb, url, opts) => { window.__posts.push({ verb, url, values: opts.values }); return Promise.resolve(); };
  });
  return { posts: () => page.evaluate(() => window.__posts) };
}

// Selects [from, to) of #id's text content (the container holds text and <mark>s only, so offsets are textContent offsets).
function select(page, id, from, to) {
  return page.evaluate(([id, from, to]) => {
    const el = document.getElementById(id);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let pos = 0, node, sn, so, en, eo;
    while ((node = walker.nextNode())) {
      const len = node.nodeValue.length;
      if (!sn && from < pos + len) { sn = node; so = from - pos; }
      if (sn && to <= pos + len) { en = node; eo = to - pos; break; }
      pos += len;
    }
    const r = document.createRange();
    r.setStart(sn, so); r.setEnd(en, eo);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, [id, from, to]);
}

// What htmx fires on the popover when the (stubbed) POST comes back.
function respond(page, successful, status = 200) {
  return page.evaluate(([successful, status]) => {
    const p = document.getElementById('text-annotate-pop');
    p.dispatchEvent(new CustomEvent('htmx:afterRequest', { bubbles: true, detail: { elt: p, successful, xhr: { status } } }));
  }, [successful, status]);
}

const pop = (page) => page.locator('#text-annotate-pop');

test('selecting text opens the popover under it, without taking focus', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await select(page, 'doc', 0, 5);
  await expect(pop(page)).toHaveAttribute('data-open', '');
  await expect(pop(page).locator('[data-ta-quote]')).toHaveText('Cloud');
  const sel = await page.locator('#doc').boundingBox();
  const box = await pop(page).boundingBox();
  expect(box.y).toBeGreaterThan(sel.y);
  expect(await page.evaluate(() => document.getElementById('text-annotate-pop').contains(document.activeElement))).toBe(false);
});

test('Boost on a manual selection posts absolute offsets, quote and context', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await select(page, 'doc', 0, 5);
  await pop(page).locator('[data-ta-action="BOOST"]').click();
  const posts = await s.posts();
  expect(posts).toHaveLength(1);
  expect(posts[0].url).toBe('/annotations');
  expect(posts[0].values).toMatchObject({ notice: 'N1', doc: 'description', action: 'BOOST', source: 'MANUAL', quote: 'Cloud', prefix: '', start: 0, end: 5 });
  expect(posts[0].values.suffix.startsWith(' migration')).toBe(true);
  expect(posts[0].values.engine).toBeUndefined();
});

test('a selection covering a mark is ENGINE; a mark with data-concept uses that concept', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  const text = await page.locator('#doc').evaluate((el) => el.textContent);
  const a = text.indexOf('air traffic');
  await select(page, 'doc', a, a + 'air traffic'.length);
  await pop(page).locator('[data-ta-action="BURY"]').click();
  await respond(page, true);
  const r = text.indexOf('radar upgrade');
  await select(page, 'doc', r, r + 'radar upgrade'.length);
  await expect(pop(page).locator('[data-ta-quote]')).toHaveText('radar upgrade');
  await pop(page).locator('[data-ta-action="BOOST"]').click();
  const posts = await s.posts();
  expect(posts[0].values).toMatchObject({ source: 'ENGINE', engine: 'solr', engineQuery: 'cloud', action: 'BURY' });
  expect(posts[1].values).toMatchObject({ source: 'ENGINE', engine: 'concept', engineQuery: 'radar', action: 'BOOST' });
});

test('a fragment container sends no offsets, and a read-only container never opens the popover', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await select(page, 'snippet', 14, 28);
  await expect(pop(page)).toHaveAttribute('data-open', '');
  await pop(page).locator('[data-ta-action="BOOST"]').click();
  const v = (await s.posts())[0].values;
  expect(v.quote).toBe('legacy systems');
  expect(v.start).toBeUndefined();
  expect(v.end).toBeUndefined();
  await respond(page, true);
  await page.evaluate(() => getSelection().removeAllRanges());
  await expect(pop(page)).not.toHaveAttribute('data-open', '');
  await select(page, 'readonly', 0, 4);
  await page.waitForTimeout(400);
  await expect(pop(page)).not.toHaveAttribute('data-open', '');
});

test('Note asks for text, then posts it; Esc closes and keeps the selection', async ({ page }, testInfo) => {
  const s = await setup(page, testInfo);
  await select(page, 'doc', 0, 5);
  await pop(page).locator('[data-ta-action="NOTE"]').click();
  await expect(pop(page).locator('textarea')).toBeFocused();
  await pop(page).locator('button[type="submit"]').click();
  await expect(pop(page).locator('[data-ta-status]')).toHaveText('Write the note first.');
  expect(await s.posts()).toHaveLength(0);
  await pop(page).locator('textarea').fill('b is for boost');   // single-key shortcuts must not fire in a text field
  await pop(page).locator('textarea').press('Control+Enter');
  const posts = await s.posts();
  expect(posts).toHaveLength(1);
  expect(posts[0].values).toMatchObject({ action: 'NOTE', note: 'b is for boost' });
});

test('Esc closes the popover and keeps the selection', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await select(page, 'doc', 0, 5);
  await expect(pop(page)).toHaveAttribute('data-open', '');
  await page.keyboard.press('Escape');
  await expect(pop(page)).not.toHaveAttribute('data-open', '');
  expect(await page.evaluate(() => getSelection().toString())).toBe('Cloud');
});

test('the a key opens the popover for the selection and focuses the first action', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await select(page, 'doc', 0, 5);
  await page.keyboard.press('a');
  await expect(pop(page).locator('[data-ta-action="BOOST"]')).toBeFocused();
  await page.keyboard.press('u');
  expect((await page.evaluate(() => window.__posts))[0].values.action).toBe('BURY');
});

test('a successful save announces, closes, clears the selection and refreshes the notes host', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await page.evaluate(() => { window.__refresh = 0; document.querySelector('[data-annotations-host]').addEventListener('annotations-changed', () => window.__refresh++); });
  await select(page, 'doc', 0, 5);
  await pop(page).locator('[data-ta-action="BOOST"]').click();
  await respond(page, true);
  await expect(page.locator('#annotation-toast')).toHaveText("Boosted 'Cloud'");
  await expect(pop(page)).not.toHaveAttribute('data-open', '');
  expect(await page.evaluate(() => getSelection().toString())).toBe('');
  expect(await page.evaluate(() => window.__refresh)).toBe(1);
});

test('a failed save keeps the popover open and says why', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await select(page, 'doc', 0, 5);
  await pop(page).locator('[data-ta-action="BOOST"]').click();
  await respond(page, false, 403);
  await expect(pop(page)).toHaveAttribute('data-open', '');
  await expect(pop(page).locator('[data-ta-status]')).toContainText('read annotations but not add');
});

test('saved spans paint with the Custom Highlight API; orphaned ones do not', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  const painted = await page.evaluate(() => {
    const out = {};
    ['ta-boost', 'ta-bury', 'ta-note'].forEach((n) => { const h = CSS.highlights.get(n); out[n] = h ? Array.from(h).map((r) => r.toString()) : null; });
    return out;
  });
  expect(painted['ta-boost']).toEqual(['Cloud']);
  expect(painted['ta-bury']).toEqual(['migration']);
  expect(painted['ta-note']).toEqual([]);
});

test('the highlights differ by underline style, not only colour', async () => {
  // A file:// page cannot read its own stylesheet's rules, so read the lib CSS from disk.
  const css = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'oconeco-ui-lib', 'src', 'main', 'resources', 'static', 'oconeco', 'css', 'text-annotate.css'), 'utf8');
  expect(css).toMatch(/::highlight\(ta-boost\)[^}]*underline solid/);
  expect(css).toMatch(/::highlight\(ta-bury\)[^}]*underline dotted/);
  expect(css).toMatch(/::highlight\(ta-note\)[^}]*underline wavy/);
});

test('m and Shift+m move focus between marks of the container', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  await select(page, 'doc', 0, 5);
  await page.keyboard.press('m');
  await expect(page.locator('#m1')).toBeFocused();
  await page.keyboard.press('m');
  await expect(page.locator('#m2')).toBeFocused();
  await page.keyboard.press('Shift+M');
  await expect(page.locator('#m1')).toBeFocused();
});

test('a page without annotatable text ignores a, m and Shift+M', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('text-annotate-none.html', testInfo));
  // A selection in plain text and a focused stray mark: still nothing for the annotator to do.
  await page.evaluate(() => {
    const r = document.createRange(); r.selectNodeContents(document.getElementById('plain'));
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    window.__keys = [];
    document.addEventListener('keydown', (e) => window.__keys.push({ key: e.key, prevented: e.defaultPrevented }));
  });
  expect(await page.evaluate(() => ['a', 'm', 'Shift+M'].map((k) => window.textAnnotate.claimsKey(k)))).toEqual([false, false, false]);
  await page.locator('#other').focus();
  for (const k of ['a', 'm', 'Shift+M']) { await page.keyboard.press(k); }
  await expect(page.locator('#text-annotate-pop')).not.toHaveAttribute('data-open', '');
  await expect(page.locator('#other')).toBeFocused();
  await page.evaluate(() => document.getElementById('stray').setAttribute('tabindex', '-1'));
  await page.locator('#stray').focus();
  await page.keyboard.press('a');
  await page.keyboard.press('m');
  await expect(page.locator('#stray')).toBeFocused();
  await expect(page.locator('#text-annotate-pop')).not.toHaveAttribute('data-open', '');
});

test('on an annotatable page, claimsKey is true for m with marks and for a only with a selection', async ({ page }, testInfo) => {
  await setup(page, testInfo);
  expect(await page.evaluate(() => [window.textAnnotate.claimsKey('a'), window.textAnnotate.claimsKey('m')])).toEqual([false, true]);
  await select(page, 'doc', 0, 5);
  expect(await page.evaluate(() => window.textAnnotate.claimsKey('a'))).toBe(true);
});
