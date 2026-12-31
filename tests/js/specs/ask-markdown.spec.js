// Ask answers render markdown, with an off toggle that is remembered (oconeco-ui#249).
// Side panel: omnibar fixture with the agent endpoints stubbed. Full page: fixtures/ask-page.html.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

const ANSWER = [
  '### 2. Other places in the UI',
  '',
  'Use **Add content** or `POST /api/v1/corpora/{id}/files`, or see [the docs](/docs/ask) and [bad](javascript:alert(1)).',
  '',
  '- first item',
  '- second item',
  '  - nested item',
  '',
  '1. step one',
  '2. step two',
  '',
  '```kotlin',
  'val x = "<b>not bold</b>"',
  '```',
  '',
  '<img src=x onerror="window.__pwned=1">',
].join('\n');

const sse = (events) => events.map(([name, data]) => 'event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n').join('');
const streamBody = (text) => sse([['token', { content: text.slice(0, 20) }], ['token', { content: text.slice(20) }], ['done', { status: 'DONE' }]]);

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

// The fixtures have no Tailwind build; this gives the evidence screenshots the look the apps get, from theme tokens only.
const EVIDENCE_CSS = `
  body { background: var(--page); color: var(--ink); font: 14px system-ui, sans-serif; margin: 0; }
  .text-ink { color: var(--ink); } .text-ink-muted { color: var(--ink-muted); } .text-accent { color: var(--accent); }
  .bg-surface { background: var(--surface); } .bg-surface-2 { background: var(--surface-2); }
  .border-line-strong { border: 1px solid var(--line-strong); } .rounded-sm { border-radius: 3px; }
  .font-semibold { font-weight: 600; } .font-mono { font-family: ui-monospace, monospace; } .text-xs { font-size: 12px; } .text-sm { font-size: 14px; }
  .text-base { font-size: 16px; } .px-1 { padding: 0 4px; } .p-2 { padding: 8px; } .px-2 { padding: 2px 8px; } .px-3 { padding: 8px 12px; } .py-2 { padding-top: 8px; padding-bottom: 8px; }
  .pl-5 { padding-left: 20px; } .list-disc { list-style: disc; } .list-decimal { list-style: decimal; } .mt-2 { margin-top: 8px; }
  .whitespace-pre { white-space: pre; } .whitespace-pre-wrap { white-space: pre-wrap; } .overflow-x-auto { overflow-x: auto; }
  .hidden { display: none; } .flex { display: flex; } .flex-col { flex-direction: column; } .flex-wrap { flex-wrap: wrap; } .items-center { align-items: center; } .gap-2 { gap: 8px; } .gap-3 { gap: 12px; }
  .ml-auto { margin-left: auto; } .ml-6 { margin-left: 24px; } .space-y-3 > * + * { margin-top: 12px; } .overflow-y-auto { overflow-y: auto; } .flex-1 { flex: 1; }
  #omnibar-ask-panel { position: fixed; top: 0; bottom: 0; right: 0; width: 420px; background: var(--surface); border-left: 1px solid var(--line-strong); display: flex; flex-direction: column; }
  #omnibar-ask-panel.hidden { display: none; }
  [data-ask-page] { max-width: 48rem; margin: 0 auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
  [data-ask-page] button { background: var(--surface); color: var(--ink); border: 1px solid var(--line-strong); border-radius: 3px; padding: 2px 8px; font-size: 12px; }
  [data-ask-question] { background: var(--surface-2); padding: 8px 12px; border-radius: 3px; }
  #omnibar-ask-panel button { background: var(--surface); color: var(--ink); border: 1px solid var(--line-strong); border-radius: 3px; padding: 2px 8px; font-size: 12px; }
`;
const THEMES = [['light', 'charcoal'], ['night', 'night']];

async function openPanel(page, testInfo, { askmd, question = 'where is the corpus page', answer = ANSWER, theme } = {}) {
  const saves = [];
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    if (p === '/api/nav/palette') { return route.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } }); }
    if (p === '/api/agent/sessions' && req.method() === 'POST') { return route.fulfill({ json: { sessionId: 's1' } }); }
    if (/\/events$/.test(p)) { return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body: streamBody(answer) }); }
    if (p === '/api/prefs/panel' && req.method() === 'PUT') { saves.push(JSON.parse(req.postData())); return route.fulfill({ status: 204, body: '' }); }
    return route.fulfill({ status: 404, body: '' });
  });
  let q = '&features=search%20ask%20jump&openin=panel&prefs=' + encodeURIComponent('/api/prefs/panel');
  if (askmd) { q += '&askmd=' + askmd; }
  if (theme) { q += '&theme=' + theme; }
  await page.goto(fixtureUrl('omnibar.html', testInfo) + q);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  await page.keyboard.press('Control+J');
  await page.keyboard.type(question);
  await expect(page.locator('#command-palette-results [role="option"]')).toContainText('Ask: ' + question);
  await page.keyboard.press('Enter');
  await expect(page.locator('#omnibar-ask-panel')).toBeVisible();
  await expect(page.locator('#omnibar-ask-panel [data-ask-answer]')).toHaveCount(1);
  await expect(page.locator('#omnibar-ask-panel [data-ask-answer]')).not.toHaveClass(/x-never/); // settle
  await expect(page.locator('#omnibar-ask-panel #ask-working')).toBeHidden();
  return saves;
}

async function expectRendered(answer) {
  await expect(answer.locator('h4')).toHaveText('2. Other places in the UI');
  await expect(answer.locator('strong')).toHaveText('Add content');
  await expect(answer.locator('code').first()).toHaveText('POST /api/v1/corpora/{id}/files');
  await expect(answer.locator(':scope > ul > li')).toHaveCount(2);
  await expect(answer.locator('ul ul > li')).toHaveText('nested item');
  await expect(answer.locator(':scope > ol > li')).toHaveCount(2);
  await expect(answer.locator('pre > code')).toHaveText('val x = "<b>not bold</b>"');
  // links: site-relative stays a link, javascript: stays the characters
  await expect(answer.locator('a')).toHaveCount(1);
  await expect(answer.locator('a')).toHaveAttribute('href', '/docs/ask');
  await expect(answer).toContainText('[bad](javascript:alert(1)');
  expect(await answer.locator('[href^="javascript"]').count()).toBe(0);
  // a raw tag is text, not an element
  expect(await answer.locator('img').count()).toBe(0);
  await expect(answer).toContainText('<img src=x onerror="window.__pwned=1">');
}

test('panel: a finished answer renders heading, bold, lists, code and a safe link; javascript: and <img> stay text', async ({ page }, testInfo) => {
  await openPanel(page, testInfo);
  await expectRendered(page.locator('#omnibar-ask-panel [data-ask-answer]'));
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
});

test('panel: toggling off shows the raw characters, is saved, and a reload keeps the choice', async ({ page }, testInfo) => {
  const saves = await openPanel(page, testInfo);
  const answer = page.locator('#omnibar-ask-panel [data-ask-answer]');
  const btn = page.locator('#omnibar-ask-markdown');
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  await expect(answer.locator('h4, strong, ul, pre')).toHaveCount(0);
  await expect(answer).toHaveText(ANSWER);
  await expect(answer).toHaveClass(/whitespace-pre-wrap/);
  expect(saves).toEqual([{ panelId: 'heuresis', askMarkdown: false }]);
  await btn.click();
  await expect(answer.locator('h4')).toHaveCount(1);
  expect(saves[1]).toEqual({ panelId: 'heuresis', askMarkdown: true });
  // "reload": the page comes back with the saved state the server renders
  await page.unroute('**/api/**');
  const again = await openPanel(page, testInfo, { askmd: 'off' });
  await expect(page.locator('#omnibar-ask-markdown')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#omnibar-ask-panel [data-ask-answer]')).toHaveText(ANSWER);
  expect(again).toEqual([]);
});

test('panel: while streaming the answer is plain text; markdown appears when it finishes', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    window.__sources = [];
    window.EventSource = class {
      constructor(url) { this.url = url; this.readyState = 1; this.l = {}; window.__sources.push(this); }
      addEventListener(type, fn) { (this.l[type] = this.l[type] || []).push(fn); }
      close() { this.readyState = 2; }
      emit(type, data) { (this.l[type] || []).forEach((fn) => fn({ data: JSON.stringify(data) })); }
    };
  });
  await page.route('**/api/nav/palette', (r) => r.fulfill({ json: { entries: [] }, headers: { ETag: '"v1"' } }));
  await page.route('**/api/agent/sessions', (r) => r.fulfill({ json: { sessionId: 's1' } }));
  await page.goto(fixtureUrl('omnibar.html', testInfo) + '&features=search%20ask%20jump&openin=panel');
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 0)));
  await page.keyboard.press('Control+J');
  await page.keyboard.type('?what is bold');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.__sources.length)).toBe(1);
  const answer = page.locator('#omnibar-ask-panel [data-ask-answer]');
  await page.evaluate(() => window.__sources[0].emit('token', { content: 'It is **bo' }));
  await expect(answer).toHaveText('It is **bo');
  expect(await answer.locator('strong').count()).toBe(0);
  await page.evaluate(() => { window.__sources[0].emit('token', { content: 'ld**.' }); window.__sources[0].emit('done', { status: 'DONE' }); });
  await expect(answer.locator('strong')).toHaveText('bold');
});

test('page: a finished server-rendered answer renders; toggle off shows raw; reload keeps the choice', async ({ page }, testInfo) => {
  const saves = [];
  await page.route('**/api/prefs/panel', (route) => { saves.push(JSON.parse(route.request().postData())); return route.fulfill({ status: 204, body: '' }); });
  const url = fixtureUrl('ask-page.html', testInfo) + '&s=s1&prefs=' + encodeURIComponent('/api/prefs/panel');
  await page.goto(url);
  // the fixture's answer node is static markup; put the finished answer in it, then flip the toggle off and on
  await page.evaluate((text) => { const el = document.querySelector('[data-ask-answer]'); el.textContent = text; el.oconecoRaw = undefined; el.removeAttribute('data-ask-raw'); }, ANSWER);
  await page.locator('[data-ask-markdown]').click();
  await expect(page.locator('[data-ask-markdown]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-ask-answer]')).toHaveText(ANSWER);
  expect(saves).toEqual([{ panelId: 'heuresis', askMarkdown: false }]);
  await page.locator('[data-ask-markdown]').click();
  await expectRendered(page.locator('[data-ask-answer]'));
  // reload with the saved choice (the app renders it as the meta)
  await page.goto(url + '&md=off');
  await expect(page.locator('[data-ask-markdown]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-ask-markdown]')).toHaveText('Markdown: off');
});

test('page: a streamed follow-up answer renders when done', async ({ page }, testInfo) => {
  await page.route('**/api/agent/sessions/*/messages', (r) => r.fulfill({ status: 202, body: '' }));
  await page.route('**/api/agent/sessions/*/events', (r) => r.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream' }, body: streamBody(ANSWER) }));
  await page.goto(fixtureUrl('ask-page.html', testInfo) + '&s=s1');
  await page.locator('[data-ask-form] input').fill('and then?');
  await page.keyboard.press('Enter');
  const answer = page.locator('[data-ask-answer]').last();
  await expectRendered(answer);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
});

// Evidence screenshots (docs/evidence/249-markdown): the panel and the page, light and night.
// Run: ASK_MD_SHOTS=1 npx playwright test specs/ask-markdown.spec.js --project=htmx-2.0.11
(process.env.ASK_MD_SHOTS ? test.describe : test.describe.skip)('evidence screenshots', () => {
  const dir = path.join(__dirname, '..', '..', '..', 'docs', 'evidence', '249-markdown');
  for (const [label, theme] of THEMES) {
    test(`panel, ${label}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 900, height: 760 });
      await openPanel(page, testInfo, { theme });
      await page.addStyleTag({ content: EVIDENCE_CSS });
      await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, `ask-panel-${label}.png`) });
    });
    test(`page, ${label}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 900, height: 760 });
      await page.goto(fixtureUrl('ask-page.html', testInfo) + '&s=s1&prefs=%2Fapi%2Fprefs%2Fpanel');
      await page.addStyleTag({ url: pathToThemes() });
      await page.addStyleTag({ content: EVIDENCE_CSS });
      await page.evaluate(([t, text]) => {
        document.documentElement.setAttribute('data-theme', t);
        const el = document.querySelector('[data-ask-answer]');
        el.textContent = text; el.oconecoRaw = undefined;
        document.querySelector('[data-ask-markdown]').click();
        document.querySelector('[data-ask-markdown]').click();
      }, [theme, ANSWER]);
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, `ask-page-${label}.png`) });
    });
  }
});

function pathToThemes() {
  return require('url').pathToFileURL(path.join(__dirname, '..', '..', '..', 'oconeco-ui-lib', 'src', 'main', 'resources', 'static', 'oconeco', 'css', 'themes.css')).href;
}
