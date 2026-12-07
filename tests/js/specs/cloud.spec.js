const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const ROWS = [
  { text: 'alpha', weight: 40, count: 40 },
  { text: 'beta', weight: 20, count: 20 },
  { text: 'gamma', weight: 10, count: 10 },
  { text: 'delta', weight: 5, count: 5 },
  { text: 'epsilon', weight: 2, count: 2 },
];

async function open(page, testInfo) {
  await page.goto(fixtureUrl('cloud.html', testInfo));
  await page.waitForFunction(() => window.OconecoCloud);
}

test('layout draws one text per row, sized by weight, with a tooltip and the caller rows untouched', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const out = await page.evaluate(async (rows) => {
    const box = document.getElementById('box');
    await window.OconecoCloud.render(box, rows, { label: 'Test cloud' });
    const texts = [...box.querySelectorAll('svg text')];
    return {
      label: box.querySelector('svg').getAttribute('aria-label'),
      words: texts.map((t) => t.firstChild.textContent),
      sizes: texts.map((t) => Number(t.getAttribute('font-size'))),
      titles: texts.map((t) => t.querySelector('title').textContent),
      fill: getComputedStyle(texts[0]).fill,
      weights: rows.map((r) => r.weight),
    };
  }, ROWS);
  expect(out.label).toBe('Test cloud');
  expect(out.words.sort()).toEqual(['alpha', 'beta', 'delta', 'epsilon', 'gamma']);
  expect(Math.max(...out.sizes)).toBe(33);
  expect(Math.min(...out.sizes)).toBeGreaterThanOrEqual(11);
  expect(out.titles).toContain('alpha (40)');
  expect(out.fill).toBe('rgb(67, 56, 202)'); // var(--accent) fallback of --oc-cloud-fill
  expect(out.weights).toEqual([40, 20, 10, 5, 2]); // d3-cloud's font-weight write never reaches the rows
});

test('--oc-cloud-fill overrides the accent', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const fill = await page.evaluate(async (rows) => {
    const box = document.getElementById('box');
    box.style.setProperty('--oc-cloud-fill', 'rgb(1, 2, 3)');
    await window.OconecoCloud.render(box, rows);
    return getComputedStyle(box.querySelector('svg text')).fill;
  }, ROWS);
  expect(fill).toBe('rgb(1, 2, 3)');
});

test('maxWords keeps the heaviest rows', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const words = await page.evaluate(async (rows) => {
    const box = document.getElementById('box');
    await window.OconecoCloud.render(box, rows, { maxWords: 2 });
    return [...box.querySelectorAll('svg text')].map((t) => t.firstChild.textContent).sort();
  }, ROWS);
  expect(words).toEqual(['alpha', 'beta']);
});

test('empty rows show the message and no svg', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => window.OconecoCloud.render(document.getElementById('box'), [], { emptyMessage: 'No terms.' }));
  await expect(page.locator('#box')).toHaveText('No terms.');
  await expect(page.locator('#box svg')).toHaveCount(0);
});

test('onClick makes words keyboard-operable: click, Enter and Space fire with the row', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(async (rows) => {
    window.__clicks = [];
    await window.OconecoCloud.render(document.getElementById('box'), rows, {
      onClick: (r) => window.__clicks.push(r.text),
      classOf: (r) => 'st-' + r.text,
      datasetFor: (r) => ({ term: r.text }),
    });
  }, ROWS);
  const alpha = page.locator('#box text[data-term="alpha"]');
  await expect(alpha).toHaveAttribute('role', 'button');
  await expect(alpha).toHaveAttribute('tabindex', '0');
  await expect(alpha).toHaveClass(/st-alpha/);
  await alpha.click();
  await alpha.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press(' ');
  expect(await page.evaluate(() => window.__clicks)).toEqual(['alpha', 'alpha', 'alpha']);
});

test('without onClick words are not focusable', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate((rows) => window.OconecoCloud.render(document.getElementById('box'), rows), ROWS);
  await expect(page.locator('#box text[tabindex]')).toHaveCount(0);
  await expect(page.locator('#box text[role]')).toHaveCount(0);
});

test('a second render replaces the first svg', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const out = await page.evaluate(async (rows) => {
    const box = document.getElementById('box');
    await window.OconecoCloud.render(box, rows);
    await window.OconecoCloud.render(box, [{ text: 'solo', weight: 1 }]);
    return { svgs: box.querySelectorAll('svg').length, words: [...box.querySelectorAll('svg text')].map((t) => t.firstChild.textContent) };
  }, ROWS);
  expect(out).toEqual({ svgs: 1, words: ['solo'] });
});

test('a render superseded while d3 is still loading does not paint', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const out = await page.evaluate(async (rows) => {
    const box = document.getElementById('box');
    // Warm d3 so both renders reach layout; then start two without awaiting the first.
    await window.OconecoCloud.render(document.getElementById('box2'), rows);
    const first = window.OconecoCloud.render(box, rows);
    const second = window.OconecoCloud.render(box, [{ text: 'newer', weight: 1 }]);
    const [a, b] = await Promise.all([first, second]);
    await new Promise((r) => setTimeout(r, 300));
    return { firstResult: a, secondIsSvg: !!b, words: [...box.querySelectorAll('svg text')].map((t) => t.firstChild.textContent) };
  }, ROWS);
  expect(out.firstResult).toBeNull();
  expect(out.secondIsSvg).toBe(true);
  expect(out.words).toEqual(['newer']);
});

test('a layout whose end fires after a newer render started does not paint', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const out = await page.evaluate(async (rows) => {
    const box = document.getElementById('box');
    await window.OconecoCloud.render(document.getElementById('box2'), rows); // loads the real d3-cloud
    // Swap in a layout that finishes only when told to, as an async/time-sliced layout would.
    const real = window.d3.layout.cloud;
    const pending = [];
    window.d3.layout.cloud = () => {
      let endCb, ws;
      const l = {
        size: () => l, words: (w) => { ws = w; return l; }, padding: () => l, rotate: () => l, font: () => l, fontSize: () => l,
        on: (_, cb) => { endCb = cb; return l; },
        start: () => { pending.push(() => endCb(ws.map((w) => Object.assign(w, { x: 0, y: 0, rotate: 0 })))); },
      };
      return l;
    };
    const first = window.OconecoCloud.render(box, [{ text: 'older', weight: 1 }]);
    await new Promise((r) => setTimeout(r, 0)); // let render 1 reach layout.start()
    const second = window.OconecoCloud.render(box, [{ text: 'newer', weight: 1 }]);
    await new Promise((r) => setTimeout(r, 0));
    pending[1](); // newer layout finishes first
    pending[0](); // the older one finishes late
    const [a, b] = await Promise.all([first, second]);
    window.d3.layout.cloud = real;
    return { firstResult: a, secondIsSvg: !!b, started: pending.length, words: [...box.querySelectorAll('svg text')].map((t) => t.firstChild.textContent) };
  }, ROWS);
  expect(out.started).toBe(2);
  expect(out.firstResult).toBeNull();
  expect(out.secondIsSvg).toBe(true);
  expect(out.words).toEqual(['newer']);
});

test('chips view draws a list with no d3 and the same click contract', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(async (rows) => {
    window.__clicks = [];
    await window.OconecoCloud.render(document.getElementById('box'), rows, { view: 'chips', onClick: (r) => window.__clicks.push(r.text) });
  }, ROWS);
  await expect(page.locator('#box li')).toHaveCount(5);
  await expect(page.locator('#box svg')).toHaveCount(0);
  expect(await page.evaluate(() => !!(window.d3 && window.d3.layout))).toBe(false); // d3 not even loaded
  await expect(page.locator('#box li > button.oc-cloud-chip')).toHaveCount(5); // native buttons, no role/tabindex needed
  await expect(page.locator('#box [role=button]')).toHaveCount(0);
  await page.locator('#box button', { hasText: 'beta' }).focus();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.__clicks)).toEqual(['beta']);
});

test('d3-cloud loads lazily on the first cloud render only', async ({ page }, testInfo) => {
  await open(page, testInfo);
  expect(await page.evaluate(() => !!(window.d3 && window.d3.layout))).toBe(false);
  await page.evaluate((rows) => window.OconecoCloud.render(document.getElementById('box'), rows), ROWS);
  expect(await page.evaluate(() => typeof window.d3.layout.cloud)).toBe('function');
});

test('when d3-cloud cannot load, words fall back to chips and nothing throws', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(async (rows) => {
    window.OconecoCloud.d3Url = 'does-not-exist.js';
    await window.OconecoCloud.render(document.getElementById('box'), rows);
  }, ROWS);
  await expect(page.locator('#box li')).toHaveCount(5);
});

test('fetchAndRender maps rows, shows loading, and an older response cannot overwrite a newer one', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const out = await page.evaluate(async () => {
    const box = document.getElementById('box');
    const slow = new Promise((res) => setTimeout(() => res({ terms: [{ t: 'old', n: 9 }] }), 150));
    const replies = [slow, Promise.resolve({ terms: [{ t: 'new', n: 3 }] })];
    window.fetch = () => replies.shift().then((j) => ({ ok: true, json: () => Promise.resolve(j) }));
    const toRows = (j) => j.terms.map((x) => ({ text: x.t, weight: x.n, count: x.n }));
    const p1 = window.OconecoCloud.fetchAndRender(box, '/a', { toRows });
    const loading = box.textContent;
    const p2 = window.OconecoCloud.fetchAndRender(box, '/b', { toRows });
    await Promise.all([p1, p2]);
    return { loading, words: [...box.querySelectorAll('svg text')].map((t) => t.firstChild.textContent), busy: box.hasAttribute('aria-busy') };
  });
  expect(out.loading).toBe('Loading...');
  expect(out.words).toEqual(['new']);
  expect(out.busy).toBe(false);
});

test('fetchAndRender shows the error message when the request fails', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(async () => {
    window.fetch = () => Promise.resolve({ ok: false, status: 500 });
    await window.OconecoCloud.fetchAndRender(document.getElementById('box'), '/x', { errorMessage: 'Nope.' });
  });
  await expect(page.locator('#box')).toHaveText('Nope.');
});

test('panel.js fires oconeco:panel-toggle and onFirstOpen runs once, on the first open', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(() => {
    window.__events = [];
    document.addEventListener('oconeco:panel-toggle', (e) => window.__events.push(e.detail));
    window.__loads = 0;
    window.OconecoCloud.onFirstOpen('cp', () => { window.__loads++; });
  });
  expect(await page.evaluate(() => window.__loads)).toBe(0); // collapsed: nothing loaded
  await page.click('#cpt');
  await expect(page.locator('#cp-body')).toBeVisible();
  await page.click('#cpt'); // close
  await page.click('#cpt'); // reopen
  expect(await page.evaluate(() => window.__loads)).toBe(1);
  expect(await page.evaluate(() => window.__events)).toEqual([
    { panelId: 'cp', open: true }, { panelId: 'cp', open: false }, { panelId: 'cp', open: true },
  ]);
});

test('onFirstOpen runs immediately for a panel that is already open', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const n = await page.evaluate(() => {
    document.getElementById('cpt').setAttribute('aria-expanded', 'true');
    let c = 0;
    window.OconecoCloud.onFirstOpen('cp', () => { c++; });
    return c;
  });
  expect(n).toBe(1);
});

test('cloud.js installs no keydown listener of its own (keydown_outside_keymap lint)', async () => {
  const src = require('fs').readFileSync(require('path').join(__dirname,
    '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js/cloud.js'), 'utf8');
  expect(src).not.toMatch(/addEventListener\(['"]keydown['"]/);
});

test('Enter/Space on other focused elements are left alone by the cloud binding', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(async (rows) => {
    window.__clicks = [];
    await window.OconecoCloud.render(document.getElementById('box'), rows, { onClick: (r) => window.__clicks.push(r.text) });
    const b = document.createElement('button');
    b.id = 'other';
    b.onclick = () => window.__clicks.push('other');
    document.body.appendChild(b);
  }, ROWS);
  await page.locator('#other').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press(' ');
  expect(await page.evaluate(() => window.__clicks)).toEqual(['other', 'other']); // once each, not swallowed or doubled
});

test('without keymap.js, clickable words are drawn as native-button chips', async ({ page }, testInfo) => {
  await open(page, testInfo);
  await page.evaluate(async (rows) => {
    window.__clicks = [];
    delete window.keymap;
    await window.OconecoCloud.render(document.getElementById('box'), rows, { onClick: (r) => window.__clicks.push(r.text) });
  }, ROWS);
  await expect(page.locator('#box svg')).toHaveCount(0);
  await page.locator('#box button', { hasText: 'gamma' }).focus();
  await page.keyboard.press(' ');
  expect(await page.evaluate(() => window.__clicks)).toEqual(['gamma']);
});

const SPREAD = Array.from({ length: 20 }, (_, i) => ({ text: 'w' + i, weight: i === 0 ? 1 : i * 5.2, count: i === 0 ? 1 : Math.round(i * 5.2) }));
SPREAD[19].count = 100; SPREAD[19].weight = 100;

test('chips default: 20 words with counts 1..100 -> top word at least 1.8x the bottom, top tier bold (#168)', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const out = await page.evaluate(async (rows) => {
    const box = document.getElementById('box');
    await window.OconecoCloud.render(box, rows, { view: 'chips' });
    const chips = [...box.querySelectorAll('.oc-cloud-chip')];
    const px = (e) => parseFloat(e.style.fontSize);
    const top = chips.find((c) => c.textContent === 'w19'), bottom = chips.find((c) => c.textContent === 'w0');
    return { ratio: px(top) / px(bottom), topW: getComputedStyle(top).fontWeight, botW: getComputedStyle(bottom).fontWeight };
  }, SPREAD);
  expect(out.ratio).toBeGreaterThanOrEqual(1.8);
  expect(out.topW).toBe('600');
  expect(out.botW).not.toBe('600');
});

test('a too-narrow range is widened to 1.8x and warns once per render (#168)', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const warnings = [];
  page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
  const out = await page.evaluate(async (rows) => {
    const box = document.getElementById('box');
    await window.OconecoCloud.render(box, rows, { view: 'chips', minPx: 12, maxPx: 16 });
    const sizes = [...box.querySelectorAll('.oc-cloud-chip')].map((c) => parseFloat(c.style.fontSize));
    return Math.max(...sizes);
  }, ROWS);
  expect(out).toBe(22); // ceil(12 * 1.8)
  expect(warnings.filter((w) => w.includes('OconecoCloud'))).toHaveLength(1);
});

test('showCount adds a muted (count) after each chip; the tooltip stays (#168)', async ({ page }, testInfo) => {
  await open(page, testInfo);
  const out = await page.evaluate(async (rows) => {
    const box = document.getElementById('box');
    await window.OconecoCloud.render(box, rows, { view: 'chips', showCount: true });
    const first = box.querySelector('.oc-cloud-chip');
    return { counts: [...box.querySelectorAll('.oc-cloud-count')].map((c) => c.textContent), title: first.title };
  }, ROWS);
  expect(out.counts).toEqual(['(40)', '(20)', '(10)', '(5)', '(2)']);
  expect(out.title).toBe('alpha (40)');
});
