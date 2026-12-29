// oconeco/tabs (oconeco-ui#314, UI-GEN-13): roving-tabindex keyboard support, shareable ?tab= URL
// deep-link (winning over saved server preferences on load per P7), history.replaceState + server-side
// persistence on click, HTMX & link-based modes, hover-card help (no title=), and rendered contrast
// across all 9 shared themes.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { fixtureUrl } = require('./helpers');

const ORIGIN = 'http://app.test';
const NODE_MODULES = path.resolve(__dirname, '../node_modules');
const LIB_JS = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/js');
const THEMES_CSS = path.resolve(__dirname, '../../../oconeco-ui-lib/src/main/resources/static/oconeco/css/themes.css');
const ALL_THEMES = [...new Set([...fs.readFileSync(THEMES_CSS, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  .matchAll(/data-theme="([a-z0-9-]+)"/g)].map((m) => m[1]))];

const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrastRatio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

test('roving tabindex: ArrowLeft/ArrowRight/Home/End wrap across enabled visible tabs and update active fill and panels', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('tabs.html', testInfo));

  const work = page.locator('#forum-main-tabs-tab-work');
  const content = page.locator('#forum-main-tabs-tab-content');
  const discussion = page.locator('#forum-main-tabs-tab-discussion');
  const disabled = page.locator('#forum-main-tabs-tab-disabled');

  await expect(content).toHaveAttribute('aria-selected', 'true');
  await expect(content).toHaveAttribute('tabindex', '0');
  await expect(work).toHaveAttribute('tabindex', '-1');
  await expect(discussion).toHaveAttribute('tabindex', '-1');
  await expect(disabled).toHaveAttribute('tabindex', '-1');
  await expect(page.locator('#pane-content')).toBeVisible();
  await expect(page.locator('#pane-discussion')).toBeHidden();

  // Focus active tab ("content"), press ArrowRight -> skips hidden tab, lands on "discussion"
  await content.focus();
  await page.keyboard.press('ArrowRight');
  await expect(discussion).toBeFocused();
  await expect(discussion).toHaveAttribute('tabindex', '0');
  await expect(content).toHaveAttribute('tabindex', '-1');
  await expect(discussion).toHaveAttribute('aria-selected', 'true');
  await expect(discussion).toHaveClass(/\bbg-accent\b/);
  await expect(discussion).toHaveClass(/\btext-accent-ink\b/);
  await expect(discussion.locator('[data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
  await expect(content).toHaveClass(/\btext-ink\b/);
  await expect(content.locator('[data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
  await expect(page.locator('#pane-discussion')).toBeVisible();
  await expect(page.locator('#pane-content')).toBeHidden();

  // ArrowRight from "discussion" skips disabled "audit" and wraps around to "work"
  await page.keyboard.press('ArrowRight');
  await expect(work).toBeFocused();
  await expect(work).toHaveAttribute('aria-selected', 'true');
  await expect(work).toHaveAttribute('tabindex', '0');
  await expect(page.locator('#pane-work')).toBeVisible();

  // ArrowLeft from "work" wraps backward to "discussion" (skipping disabled "audit")
  await page.keyboard.press('ArrowLeft');
  await expect(discussion).toBeFocused();
  await expect(discussion).toHaveAttribute('aria-selected', 'true');

  // Home jumps to first selectable ("work"), End jumps to last selectable ("discussion")
  await page.keyboard.press('Home');
  await expect(work).toBeFocused();
  await expect(work).toHaveAttribute('aria-selected', 'true');

  await page.keyboard.press('End');
  await expect(discussion).toBeFocused();
  await expect(discussion).toHaveAttribute('aria-selected', 'true');
});

test('hover-card help opens on keyboard i when tab is focused and closes on Escape; interactive help card uses role="group" with reachable link (oconeco-ui#334)', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('tabs.html', testInfo));
  const work = page.locator('#forum-main-tabs-tab-work');
  const workCard = page.locator('#forum-main-tabs-help-work');

  await expect(work).not.toHaveAttribute('title', /.+/);
  await expect(workCard).toHaveAttribute('role', 'tooltip');
  await expect(workCard).toBeHidden();

  await work.focus();
  await page.keyboard.press('i');
  await expect(workCard).toBeVisible();
  await expect(workCard).toContainText('Open action items filed in this forum.');

  await page.keyboard.press('Escape');
  await expect(workCard).toBeHidden();

  // Interactive hover card with an <a> link uses role="group" (never role="tooltip") and stays open when focusing the link.
  const content = page.locator('#forum-main-tabs-tab-content');
  const contentCard = page.locator('#forum-main-tabs-help-content');
  await expect(contentCard).toHaveAttribute('role', 'group');
  await content.focus();
  await page.keyboard.press('i');
  await expect(contentCard).toBeVisible();
  await page.locator('#content-help-link').focus();
  await expect(page.locator('#content-help-link')).toBeFocused();
  await expect(contentCard).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(contentCard).toBeHidden();
});

test('tabs ARIA structure: role="tablist" owns only role="tab" elements and keeps aside outside', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('tabs.html', testInfo));
  const result = await page.evaluate(() => {
    const tablist = document.getElementById('forum-main-tabs');
    const aside = document.getElementById('forum-main-aside');
    const directChildren = Array.from(tablist.children).map((el) => el.getAttribute('role'));
    return {
      tablistRole: tablist.getAttribute('role'),
      asideInsideTablist: tablist.contains(aside),
      directChildren,
    };
  });
  expect(result.tablistRole).toBe('tablist');
  expect(result.asideInsideTablist).toBe(false);
  expect(result.directChildren.every((r) => r === 'tab')).toBe(true);
});

async function setupServer(page, testInfo) {
  const saves = [];
  const htmxLoads = [];
  const htmxJs = fs.readFileSync(path.join(NODE_MODULES, testInfo.project.metadata.htmxDir, 'dist/htmx.min.js'));
  const tinykeys = fs.readFileSync(path.join(NODE_MODULES, 'tinykeys/dist/tinykeys.umd.js'));

  const serverPage = (savedMain = 'content', savedCloud = 'words') => `<!doctype html>
<html data-theme="charcoal"><head><meta charset="utf-8"><title>tabs server</title>
<meta name="_csrf" content="tok-123"><meta name="_csrf_header" content="X-CSRF-TOKEN">
<meta name="oconeco-panel-prefs-url" content="/me/panel-prefs">
<style>[hidden]{display:none!important}.hidden{display:none!important}</style>
<script src="/htmx.js"></script><script src="/tinykeys.js"></script>
<script src="/lib/keymap.js"></script><script src="/lib/tabs.js"></script>
</head><body>
<div id="forum-main-tabs" role="tablist" aria-label="Forum content"
     data-oconeco-tabs data-tabs-variant="bar" data-tab-param="tab"
     data-tab-save-url="/forums/42/layout" data-tab-save-param="tab">
  <button type="button" id="tab-work" role="tab" data-tab-key="work"
          aria-selected="${savedMain === 'work'}" aria-controls="pane-work" tabindex="${savedMain === 'work' ? '0' : '-1'}"
          class="${savedMain === 'work' ? 'bg-accent text-accent-ink font-semibold' : 'text-ink hover:bg-surface'}">Work</button>
  <button type="button" id="tab-content" role="tab" data-tab-key="content"
          aria-selected="${savedMain === 'content'}" aria-controls="pane-content" tabindex="${savedMain === 'content' ? '0' : '-1'}"
          class="${savedMain === 'content' ? 'bg-accent text-accent-ink font-semibold' : 'text-ink hover:bg-surface'}">Content</button>
  <button type="button" id="tab-discussion" role="tab" data-tab-key="discussion"
          aria-selected="${savedMain === 'discussion'}" aria-controls="pane-discussion" tabindex="${savedMain === 'discussion' ? '0' : '-1'}"
          class="${savedMain === 'discussion' ? 'bg-accent text-accent-ink font-semibold' : 'text-ink hover:bg-surface'}">Discussion</button>
</div>
<div id="pane-work" role="tabpanel"${savedMain === 'work' ? '' : ' hidden'}>Work body</div>
<div id="pane-content" role="tabpanel"${savedMain === 'content' ? '' : ' hidden'}>Content body</div>
<div id="pane-discussion" role="tabpanel"${savedMain === 'discussion' ? '' : ' hidden'}>Discussion body</div>

<div id="cloud-tabs" role="tablist" aria-label="Cloud"
     data-oconeco-tabs data-tabs-variant="segmented" data-tab-param="cloud_tab"
     data-tab-save-panel-id="forum-lens-clouds">
  <button type="button" id="cloud-words" role="tab" data-tab-key="words"
          aria-selected="${savedCloud === 'words'}" aria-controls="cloud-pane-words" tabindex="0"
          class="${savedCloud === 'words' ? 'bg-accent text-accent-ink font-semibold' : 'text-ink hover:bg-band'}">Words</button>
  <button type="button" id="cloud-concepts" role="tab" data-tab-key="concepts"
          aria-selected="${savedCloud === 'concepts'}" aria-controls="cloud-pane-concepts" tabindex="-1"
          class="${savedCloud === 'concepts' ? 'bg-accent text-accent-ink font-semibold' : 'text-ink hover:bg-band'}">Concepts</button>
</div>
<div id="cloud-pane-words" role="tabpanel"${savedCloud === 'words' ? '' : ' hidden'}>Words body</div>
<div id="cloud-pane-concepts" role="tabpanel"${savedCloud === 'concepts' ? '' : ' hidden'}>Concepts body</div>

<div id="htmx-tabs" role="tablist" aria-label="Corpus sections"
     data-oconeco-tabs data-tabs-variant="bar" data-tab-param="corpus_tab">
  <button type="button" id="hx-overview" role="tab" data-tab-key="overview"
          aria-selected="true" aria-controls="htmx-panel" tabindex="0"
          hx-get="/corpora/7/tab/overview" hx-target="#htmx-panel" hx-swap="innerHTML"
          class="bg-accent text-accent-ink font-semibold">Overview</button>
  <button type="button" id="hx-sources" role="tab" data-tab-key="sources"
          aria-selected="false" aria-controls="htmx-panel" tabindex="-1"
          hx-get="/corpora/7/tab/sources" hx-target="#htmx-panel" hx-swap="innerHTML"
          class="text-ink hover:bg-surface">Sources</button>
  <button type="button" id="hx-runs" role="tab" data-tab-key="runs"
          aria-selected="false" aria-controls="htmx-panel" tabindex="-1"
          hx-get="/corpora/7/tab/runs" hx-target="#htmx-panel" hx-swap="innerHTML"
          class="text-ink hover:bg-surface">Runs</button>
</div>
<div id="htmx-panel" role="tabpanel">Loaded: overview</div>

<nav id="link-tabs" aria-label="Search routes"
     data-oconeco-tabs data-tabs-variant="bar" data-tab-param=""
     data-tab-save-url="/search/tab-pref">
  <a id="link-saved" data-tab-key="saved" href="/search/saved" aria-current="page"
     class="bg-accent text-accent-ink font-semibold">Saved</a>
  <a id="link-history" data-tab-key="history" href="/search/history"
     class="text-ink hover:bg-surface">History</a>
</nav>
</body></html>`;

  await page.route(`${ORIGIN}/**`, (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const serve = (body, type = 'text/html') => route.fulfill({ status: 200, contentType: type, body });
    if (u.pathname === '/htmx.js') return serve(htmxJs, 'text/javascript');
    if (u.pathname === '/tinykeys.js') return serve(tinykeys, 'text/javascript');
    if (u.pathname.startsWith('/lib/')) return serve(fs.readFileSync(path.join(LIB_JS, path.basename(u.pathname))), 'text/javascript');
    if (req.method() === 'POST' || req.method() === 'PUT') {
      saves.push({
        method: req.method(),
        path: u.pathname,
        csrf: req.headers()['x-csrf-token'] || '',
        body: req.postData() || '',
      });
      return route.fulfill({ status: 204, body: '' });
    }
    if (u.pathname.startsWith('/corpora/7/tab/')) {
      const name = path.basename(u.pathname);
      htmxLoads.push(name);
      return serve(`Loaded: ${name}`);
    }
    if (u.pathname.startsWith('/search/')) {
      return serve(`<!doctype html><html><body>Navigated: ${u.pathname}</body></html>`);
    }
    return serve(serverPage('content', 'words'));
  });

  return { saves, htmxLoads };
}

test('URL ?tab= always overrides saved server preference on load without saving, and clicking updates URL via replaceState + saves server-side', async ({ page }, testInfo) => {
  const { saves } = await setupServer(page, testInfo);

  // Server rendered saved preference "content", but URL carries ?tab=work&cloud_tab=concepts&keep=1 (P7)
  await page.goto(`${ORIGIN}/forums/42?tab=work&cloud_tab=concepts&keep=1`);

  await expect(page.locator('#tab-work')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#tab-content')).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('#pane-work')).toBeVisible();
  await expect(page.locator('#pane-content')).toBeHidden();
  await expect(page.locator('#cloud-concepts')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#cloud-pane-concepts')).toBeVisible();

  // Opening a shared deep-link must NOT overwrite the viewer's saved preference
  expect(saves).toEqual([]);

  // Clicking "Discussion" updates ?tab=discussion via history.replaceState (keeping keep=1 & cloud_tab=concepts) and POSTs saveUrl
  const historyLenBefore = await page.evaluate(() => window.history.length);
  await page.click('#tab-discussion');
  await expect(page.locator('#tab-discussion')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#pane-discussion')).toBeVisible();
  await expect(page.locator('#pane-work')).toBeHidden();

  const afterClickUrl = new URL(page.url());
  expect(afterClickUrl.searchParams.get('tab')).toBe('discussion');
  expect(afterClickUrl.searchParams.get('cloud_tab')).toBe('concepts');
  expect(afterClickUrl.searchParams.get('keep')).toBe('1');
  expect(await page.evaluate(() => window.history.length)).toBe(historyLenBefore);

  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toEqual({
    method: 'POST',
    path: '/forums/42/layout',
    csrf: 'tok-123',
    body: 'tab=discussion',
  });

  // Clicking segmented "Words" updates ?cloud_tab=words and PUTs panel-prefs JSON without disturbing ?tab=discussion
  await page.click('#cloud-words');
  const afterCloudUrl = new URL(page.url());
  expect(afterCloudUrl.searchParams.get('tab')).toBe('discussion');
  expect(afterCloudUrl.searchParams.get('cloud_tab')).toBe('words');

  await expect.poll(() => saves.length).toBe(2);
  expect(saves[1]).toEqual({
    method: 'PUT',
    path: '/me/panel-prefs',
    csrf: 'tok-123',
    body: JSON.stringify({ panelId: 'forum-lens-clouds', tab: 'words' }),
  });
});

test('HTMX and link-based tabs: ArrowRight moves roving focus without intermediate requests, Enter/Space activates', async ({ page }, testInfo) => {
  const { saves, htmxLoads } = await setupServer(page, testInfo);
  await page.goto(`${ORIGIN}/forums/42`);

  // HTMX tabs: arrow past "Sources" onto "Runs" -> zero requests until Enter/click
  await page.locator('#hx-overview').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#hx-sources')).toBeFocused();
  await expect(page.locator('#hx-sources')).toHaveAttribute('tabindex', '0');
  expect(htmxLoads).toEqual([]);

  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#hx-runs')).toBeFocused();
  expect(htmxLoads).toEqual([]);

  await page.keyboard.press('Enter');
  await expect(page.locator('#htmx-panel')).toHaveText('Loaded: runs');
  await expect(page.locator('#hx-runs')).toHaveAttribute('aria-selected', 'true');
  expect(htmxLoads).toEqual(['runs']);
  expect(new URL(page.url()).searchParams.get('corpus_tab')).toBe('runs');

  // Programmatic OconecoTabs.activate triggers hx-get on HTMX tabs
  await page.evaluate(() => window.OconecoTabs.activate('htmx-tabs', 'sources'));
  await expect(page.locator('#htmx-panel')).toHaveText('Loaded: sources');
  await expect(page.locator('#hx-sources')).toHaveAttribute('aria-selected', 'true');
  expect(htmxLoads).toEqual(['runs', 'sources']);
  expect(new URL(page.url()).searchParams.get('corpus_tab')).toBe('sources');

  // data-tabs-activation="auto" on an HTMX strip fires hx-get on ArrowRight
  await page.evaluate(() => document.getElementById('htmx-tabs').setAttribute('data-tabs-activation', 'auto'));
  await page.locator('#hx-sources').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#htmx-panel')).toHaveText('Loaded: runs');
  expect(htmxLoads).toEqual(['runs', 'sources', 'runs']);

  // Full-page link nav strip (<nav> + aria-current="page", no role="tab"): natural Tab order, Enter persists & navigates (oconeco-ui#334)
  await expect(page.locator('#link-tabs')).not.toHaveAttribute('role', 'tablist');
  await expect(page.locator('#link-saved')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#link-saved')).not.toHaveAttribute('role', 'tab');
  await expect(page.locator('#link-history')).not.toHaveAttribute('aria-current', /.+/);
  await expect(page.locator('#link-history')).not.toHaveAttribute('role', 'tab');

  await page.locator('#link-saved').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#link-history')).toBeFocused();
  expect(new URL(page.url()).pathname).toBe('/forums/42');

  await page.keyboard.press('Enter');
  await expect(page.locator('body')).toContainText('Navigated: /search/history');
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toMatchObject({ method: 'POST', path: '/search/tab-pref', body: 'tab=history' });
});

test('rendered active-tab fill and text contrast meet UI-GEN-13 across all 9 themes', async ({ page }, testInfo) => {
  if (testInfo.project.name !== 'htmx-2.0.11') return;
  expect(ALL_THEMES.length).toBeGreaterThanOrEqual(9);

  for (const theme of ALL_THEMES) {
    const url = pathToFileURL(path.join(__dirname, '..', 'fixtures', 'tabs.html')).href + `?theme=${theme}`;
    await page.goto(url);
    const measured = await page.evaluate(() => {
      const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number).slice(0, 3);
      const barStrip = rgb(getComputedStyle(document.getElementById('forum-main-tabs-bar')).backgroundColor);
      const barActive = document.getElementById('forum-main-tabs-tab-content');
      const barActiveBg = rgb(getComputedStyle(barActive).backgroundColor);
      const barActiveFg = rgb(getComputedStyle(barActive).color);
      const barActiveBadgeFg = rgb(getComputedStyle(barActive.querySelector('[data-tab-badge]')).color);
      const barInactive = document.getElementById('forum-main-tabs-tab-work');
      const barInactiveFg = rgb(getComputedStyle(barInactive).color);

      const segStrip = rgb(getComputedStyle(document.getElementById('cloud-tabs')).backgroundColor);
      const segActiveBg = rgb(getComputedStyle(document.getElementById('cloud-tabs-tab-words')).backgroundColor);
      const segInactiveFg = rgb(getComputedStyle(document.getElementById('cloud-tabs-tab-concepts')).color);

      return { barStrip, barActiveBg, barActiveFg, barActiveBadgeFg, barInactiveFg, segStrip, segActiveBg, segInactiveFg };
    });

    expect(contrastRatio(measured.barActiveBg, measured.barStrip), `${theme}: BAR active fill vs --band`).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(measured.segActiveBg, measured.segStrip), `${theme}: SEGMENTED active fill vs --surface-2`).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(measured.barActiveFg, measured.barActiveBg), `${theme}: active tab text on --accent`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(measured.barActiveBadgeFg, measured.barActiveBg), `${theme}: active tab badge on --accent`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(measured.barInactiveFg, measured.barStrip), `${theme}: BAR clickable inactive text on --band`).toBeGreaterThanOrEqual(7.0);
    expect(contrastRatio(measured.segInactiveFg, measured.segStrip), `${theme}: SEGMENTED clickable inactive text on --surface-2`).toBeGreaterThanOrEqual(7.0);
  }
});
