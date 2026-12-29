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

<nav id="nav-url-tabs" aria-label="Library routes"
     data-oconeco-tabs data-tabs-variant="bar" data-tab-param="nav_tab"
     data-tab-save-url="/library/tab-pref">
  <a id="nav-saved" data-tab-key="saved" href="/library?nav_tab=saved" aria-current="page"
     class="bg-accent text-accent-ink font-semibold">
    <span data-tab-label>Saved</span>
    <span data-tab-badge class="text-xs font-normal tabular-nums text-accent-ink">5</span>
  </a>
  <a id="nav-history" data-tab-key="history" href="/library?nav_tab=history"
     class="text-ink hover:bg-surface">
    <span data-tab-label>History</span>
    <span data-tab-badge class="text-xs font-normal tabular-nums text-ink-muted">12</span>
  </a>
  <a id="nav-recent" data-tab-key="recent" href="/library?nav_tab=recent"
     class="text-ink hover:bg-surface">
    <span data-tab-label>Recent</span>
    <span data-tab-badge class="text-xs font-normal tabular-nums text-ink-muted">3</span>
  </a>
  <a id="nav-disabled" data-tab-key="locked" aria-disabled="true"
     class="text-ink-muted cursor-not-allowed">
    <span data-tab-label>Locked</span>
  </a>
</nav>

<div id="mixed-tabs-bar" data-no-fold>
  <div id="mixed-tabs" role="tablist" aria-label="Mixed views"
       data-oconeco-tabs data-tabs-variant="bar" data-tabs-group="mixed-tabs"
       data-tab-param="mixed_tab" data-tab-save-url="/mixed/tab-pref">
    <button type="button" id="mixed-locked" role="tab" data-tab-key="locked"
            aria-selected="false" aria-disabled="true" disabled tabindex="-1"
            class="text-ink-muted cursor-not-allowed">Locked</button>
    <button type="button" id="mixed-overview" role="tab" data-tab-key="overview"
            aria-selected="true" aria-controls="mixed-pane-overview" tabindex="0"
            class="bg-accent text-accent-ink font-semibold">
      <span data-tab-label>Overview</span>
      <span data-tab-badge class="text-xs font-normal tabular-nums text-accent-ink">4</span>
    </button>
    <button type="button" id="mixed-details" role="tab" data-tab-key="details"
            aria-selected="false" aria-controls="mixed-pane-details" tabindex="-1"
            class="text-ink hover:bg-surface">
      <span data-tab-label>Details</span>
      <span data-tab-badge class="text-xs font-normal tabular-nums text-ink-muted">9</span>
    </button>
  </div>
  <nav id="mixed-tabs-nav" aria-label="Mixed views"
       data-oconeco-tabs data-tabs-variant="bar" data-tabs-group="mixed-tabs"
       data-tab-param="mixed_tab" data-tab-save-url="/mixed/tab-pref">
    <a id="mixed-reports" data-tab-key="reports" href="/mixed/reports"
       class="text-ink hover:bg-surface">
      <span data-tab-label>Reports</span>
      <span data-tab-badge class="text-xs font-normal tabular-nums text-ink-muted">2</span>
    </a>
    <a id="mixed-settings" data-tab-key="settings" href="/mixed/settings"
       class="text-ink hover:bg-surface">
      <span data-tab-label>Settings</span>
      <span data-tab-badge class="text-xs font-normal tabular-nums text-ink-muted">1</span>
    </a>
    <a id="mixed-admin" data-tab-key="admin" aria-disabled="true"
       class="text-ink-muted cursor-not-allowed">
      <span data-tab-label>Admin</span>
    </a>
  </nav>
</div>
<div id="mixed-pane-overview" role="tabpanel">Mixed overview</div>
<div id="mixed-pane-details" role="tabpanel" hidden>Mixed details</div>

<div id="other-mixed-tabs-bar" data-no-fold>
  <div id="other-mixed-tabs" role="tablist" aria-label="Secondary mixed views"
       data-oconeco-tabs data-tabs-variant="bar"
       data-tab-param="other_mixed_tab" data-tab-save-url="/other-mixed/tab-pref">
    <button type="button" id="other-mixed-alpha" role="tab" data-tab-key="alpha"
            aria-selected="false" aria-controls="other-mixed-pane-alpha" tabindex="-1"
            class="text-ink hover:bg-surface">
      <span data-tab-label>Alpha</span>
      <span data-tab-badge class="text-xs font-normal tabular-nums text-ink-muted">7</span>
    </button>
    <button type="button" id="other-mixed-beta" role="tab" data-tab-key="beta"
            aria-selected="false" aria-controls="other-mixed-pane-beta" tabindex="-1"
            class="text-ink hover:bg-surface">
      <span data-tab-label>Beta</span>
      <span data-tab-badge class="text-xs font-normal tabular-nums text-ink-muted">3</span>
    </button>
  </div>
  <nav id="other-mixed-tabs-nav" aria-label="Secondary mixed views"
       data-oconeco-tabs data-tabs-variant="bar"
       data-tab-param="other_mixed_tab" data-tab-save-url="/other-mixed/tab-pref">
    <a id="other-mixed-gamma" data-tab-key="gamma" href="/other-mixed/gamma" aria-current="page"
       class="bg-accent text-accent-ink font-semibold">
      <span data-tab-label>Gamma</span>
      <span data-tab-badge class="text-xs font-normal tabular-nums text-accent-ink">5</span>
    </a>
    <a id="other-mixed-delta" data-tab-key="delta" href="/other-mixed/delta"
       class="text-ink hover:bg-surface">
      <span data-tab-label>Delta</span>
      <span data-tab-badge class="text-xs font-normal tabular-nums text-ink-muted">8</span>
    </a>
  </nav>
</div>
<div id="other-mixed-pane-alpha" role="tabpanel" hidden>Other alpha</div>
<div id="other-mixed-pane-beta" role="tabpanel" hidden>Other beta</div>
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

test('nav link strip: URL param overrides server-rendered highlight on load and after Back/Forward without saving or adding tab roles (oconeco-ui#334)', async ({ page }, testInfo) => {
  const { saves } = await setupServer(page, testInfo);

  const assertNavSemanticsIntact = async () => {
    const attrs = await page.evaluate(() => {
      const nav = document.getElementById('nav-url-tabs');
      return {
        navRole: nav.getAttribute('role'),
        links: Array.from(nav.querySelectorAll('a[data-tab-key]')).map((a) => ({
          id: a.id,
          role: a.getAttribute('role'),
          ariaSelected: a.getAttribute('aria-selected'),
          tabindex: a.getAttribute('tabindex'),
        })),
      };
    });
    expect(attrs.navRole).toBeNull();
    for (const link of attrs.links) {
      expect(link.role, `${link.id} must not have role`).toBeNull();
      expect(link.ariaSelected, `${link.id} must not have aria-selected`).toBeNull();
      expect(link.tabindex, `${link.id} must not have roving tabindex`).toBeNull();
    }
  };

  const assertNavHighlighted = async (activeId, inactiveIds) => {
    const active = page.locator(`#${activeId}`);
    await expect(active).toHaveAttribute('aria-current', 'page');
    await expect(active).toHaveClass(/\bbg-accent\b/);
    await expect(active).toHaveClass(/\btext-accent-ink\b/);
    await expect(active).toHaveClass(/\bfont-semibold\b/);
    await expect(active.locator('[data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
    await expect(active.locator('[data-tab-badge]')).not.toHaveClass(/\btext-ink-muted\b/);

    for (const id of inactiveIds) {
      const link = page.locator(`#${id}`);
      await expect(link).not.toHaveAttribute('aria-current', /.+/);
      await expect(link).not.toHaveClass(/\bbg-accent\b/);
      await expect(link).toHaveClass(/\btext-ink\b/);
      await expect(link).toHaveClass(/\bhover:bg-surface\b/);
      await expect(link.locator('[data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
      await expect(link.locator('[data-tab-badge]')).not.toHaveClass(/\btext-accent-ink\b/);
    }

    const disabled = page.locator('#nav-disabled');
    await expect(disabled).not.toHaveAttribute('aria-current', /.+/);
    await expect(disabled).not.toHaveClass(/\bbg-accent\b/);
  };

  // Server rendered #nav-saved as active, but URL carries ?nav_tab=history (P7)
  await page.goto(`${ORIGIN}/forums/42?nav_tab=history`);
  await assertNavHighlighted('nav-history', ['nav-saved', 'nav-recent']);
  await assertNavSemanticsIntact();
  expect(saves).toEqual([]);

  // Push a second URL state (?nav_tab=recent) and sync, then exercise browser Back and Forward (popstate)
  await page.evaluate(() => {
    window.history.pushState({ step: 2 }, '', '/forums/42?nav_tab=recent');
    window.OconecoTabs.sync(document);
  });
  await assertNavHighlighted('nav-recent', ['nav-saved', 'nav-history']);
  await assertNavSemanticsIntact();
  expect(saves).toEqual([]);

  await page.goBack();
  await assertNavHighlighted('nav-history', ['nav-saved', 'nav-recent']);
  await assertNavSemanticsIntact();
  expect(saves).toEqual([]);

  await page.goForward();
  await assertNavHighlighted('nav-recent', ['nav-saved', 'nav-history']);
  await assertNavSemanticsIntact();
  expect(saves).toEqual([]);

  // htmx:historyRestore also re-syncs nav strip highlight from URL without saving
  await page.evaluate(() => {
    window.history.replaceState(null, '', '/forums/42?nav_tab=saved');
    document.dispatchEvent(new CustomEvent('htmx:historyRestore', { bubbles: true }));
  });
  await assertNavHighlighted('nav-saved', ['nav-history', 'nav-recent']);
  await assertNavSemanticsIntact();
  expect(saves).toEqual([]);
});

test('nav link strip: unmatched or disabled URL param leaves server highlight intact, and OconecoTabs.activate moves nav highlight cleanly (oconeco-ui#334)', async ({ page }, testInfo) => {
  const { saves } = await setupServer(page, testInfo);

  // Unknown key leaves server-rendered #nav-saved untouched
  await page.goto(`${ORIGIN}/forums/42?nav_tab=nonexistent`);
  await expect(page.locator('#nav-saved')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#nav-saved')).toHaveClass(/\bbg-accent\b/);
  await expect(page.locator('#nav-history')).not.toHaveAttribute('aria-current', /.+/);
  expect(saves).toEqual([]);

  // Disabled key also leaves server-rendered #nav-saved untouched
  await page.goto(`${ORIGIN}/forums/42?nav_tab=locked`);
  await expect(page.locator('#nav-saved')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#nav-disabled')).not.toHaveAttribute('aria-current', /.+/);
  expect(saves).toEqual([]);

  // Programmatic OconecoTabs.activate moves aria-current="page" + fill/badge classes without adding tab roles or persisting
  const apiResult = await page.evaluate(() => {
    const events = [];
    document.getElementById('nav-url-tabs').addEventListener('oconeco:tab-change', (e) => events.push(e.detail));
    const ok = window.OconecoTabs.activate('nav-url-tabs', 'history');
    const disabledOk = window.OconecoTabs.activate('nav-url-tabs', 'locked');
    const missingOk = window.OconecoTabs.activate('nav-url-tabs', 'missing');
    return { ok, disabledOk, missingOk, events };
  });
  expect(apiResult.ok).toBe(true);
  expect(apiResult.disabledOk).toBe(false);
  expect(apiResult.missingOk).toBe(false);
  expect(apiResult.events).toEqual([{ stripId: 'nav-url-tabs', tab: 'history', previousTab: 'saved', source: 'api' }]);
  await expect(page.locator('#nav-history')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#nav-history')).toHaveClass(/\bbg-accent\b/);
  await expect(page.locator('#nav-history [data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
  await expect(page.locator('#nav-saved')).not.toHaveAttribute('aria-current', /.+/);
  await expect(page.locator('#nav-saved [data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
  await expect(page.locator('#nav-history')).not.toHaveAttribute('role', /.+/);
  await expect(page.locator('#nav-history')).not.toHaveAttribute('aria-selected', /.+/);
  await expect(page.locator('#nav-history')).not.toHaveAttribute('tabindex', /.+/);
  expect(new URL(page.url()).searchParams.get('nav_tab')).toBe('history');
  expect(saves).toEqual([]);
});

test('mixed strip fixture: clicking or arrowing to a button tab clears the active sibling nav link and keeps links outside tablist (oconeco-ui#334)', async ({ page }, testInfo) => {
  await page.goto(fixtureUrl('tabs.html', testInfo));

  // Initial state: nav link "reports" is active; links stay outside role="tablist"; tablist has exactly one enabled tab with tabindex="0".
  const structure = await page.evaluate(() => {
    const tablist = document.getElementById('mixed-tabs');
    const nav = document.getElementById('mixed-tabs-nav');
    const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
    const zeroTabs = tabs.filter((t) => t.getAttribute('tabindex') === '0');
    return {
      tablistContainsNav: tablist.contains(nav),
      navLinksCount: nav.querySelectorAll('a[data-tab-key]').length,
      tablistLinksCount: tablist.querySelectorAll('a').length,
      zeroTabIds: zeroTabs.map((t) => t.id),
      zeroTabDisabled: zeroTabs.map((t) => t.disabled || t.getAttribute('aria-disabled') === 'true'),
    };
  });
  expect(structure.tablistContainsNav).toBe(false);
  expect(structure.navLinksCount).toBe(3);
  expect(structure.tablistLinksCount).toBe(0);
  expect(structure.zeroTabIds).toEqual(['mixed-tabs-tab-overview']);
  expect(structure.zeroTabDisabled).toEqual([false]);

  const overview = page.locator('#mixed-tabs-tab-overview');
  const details = page.locator('#mixed-tabs-tab-details');
  const reports = page.locator('#mixed-tabs-tab-reports');
  const settings = page.locator('#mixed-tabs-tab-settings');

  await expect(reports).toHaveAttribute('aria-current', 'page');
  await expect(reports).toHaveClass(/\bbg-accent\b/);
  await expect(reports.locator('[data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);

  // Clicking a button tab while a link is active clears the link highlight so only one item is filled.
  await details.click();
  await expect(details).toHaveAttribute('aria-selected', 'true');
  await expect(details).toHaveClass(/\bbg-accent\b/);
  await expect(details).toHaveClass(/\btext-accent-ink\b/);
  await expect(details.locator('[data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
  await expect(page.locator('#mixed-pane-details')).toBeVisible();

  await expect(reports).not.toHaveAttribute('aria-current', /.+/);
  await expect(reports).not.toHaveClass(/\bbg-accent\b/);
  await expect(reports).toHaveClass(/\btext-ink\b/);
  await expect(reports.locator('[data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
  await expect(reports.locator('[data-tab-badge]')).not.toHaveClass(/\btext-accent-ink\b/);

  const activeCountAfterClick = await page.locator('#mixed-tabs-bar .bg-accent').count();
  expect(activeCountAfterClick).toBe(1);

  // Programmatic activate on a link key switches highlight back to nav without navigating, and preserves one enabled tabindex="0" in tablist.
  const urlBefore = page.url();
  const apiOk = await page.evaluate(() => window.OconecoTabs.activate('mixed-tabs', 'settings', { updateUrl: false }));
  expect(apiOk).toBe(true);
  expect(page.url()).toBe(urlBefore);
  await expect(settings).toHaveAttribute('aria-current', 'page');
  await expect(settings).toHaveClass(/\bbg-accent\b/);
  await expect(settings.locator('[data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
  await expect(details).toHaveAttribute('aria-selected', 'false');
  await expect(details).not.toHaveClass(/\bbg-accent\b/);
  await expect(details.locator('[data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
  expect(await page.locator('#mixed-tabs-bar .bg-accent').count()).toBe(1);

  const rovingAfterLink = await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('#mixed-tabs [role="tab"]'));
    return tabs.filter((t) => t.getAttribute('tabindex') === '0').map((t) => ({ id: t.id, disabled: t.disabled }));
  });
  expect(rovingAfterLink.length).toBe(1);
  expect(rovingAfterLink[0].disabled).toBe(false);

  // Keyboard ArrowRight from the reachable tab activates the next button tab and clears the active link.
  await page.locator(`#${rovingAfterLink[0].id}`).focus();
  await page.keyboard.press('ArrowRight');
  await expect(settings).not.toHaveAttribute('aria-current', /.+/);
  await expect(settings).not.toHaveClass(/\bbg-accent\b/);
  expect(await page.locator('#mixed-tabs-bar .bg-accent').count()).toBe(1);

  // Separate strip (#forum-main-tabs) on the same fixture page stays completely untouched.
  await expect(page.locator('#forum-main-tabs-tab-content')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#forum-main-tabs-tab-content')).toHaveClass(/\bbg-accent\b/);
  await expect(overview).toHaveAttribute('aria-selected', 'true');
});

test('mixed strip: URL key matching a link clears server-selected button tab on load, Back/Forward, and htmx:historyRestore while preserving roving tabindex (oconeco-ui#334)', async ({ page }, testInfo) => {
  const { saves } = await setupServer(page, testInfo);

  const assertSingleActive = async (barId, expectedId, kind) => {
    const state = await page.evaluate(({ barId: id }) => {
      const bar = document.getElementById(id);
      const tablist = bar.querySelector('[role="tablist"]');
      const nav = bar.querySelector('nav[data-oconeco-tabs]');
      const filled = Array.from(bar.querySelectorAll('.bg-accent')).map((el) => el.id);
      const selectedTabs = Array.from(tablist.querySelectorAll('[role="tab"][aria-selected="true"]')).map((el) => el.id);
      const currentLinks = Array.from(nav.querySelectorAll('a[aria-current="page"]')).map((el) => el.id);
      const zeroTabs = Array.from(tablist.querySelectorAll('[role="tab"]'))
        .filter((el) => el.getAttribute('tabindex') === '0')
        .map((el) => ({ id: el.id, disabled: el.disabled || el.getAttribute('aria-disabled') === 'true' }));
      const navLinkRoles = Array.from(nav.querySelectorAll('a')).map((a) => ({
        id: a.id,
        role: a.getAttribute('role'),
        ariaSelected: a.getAttribute('aria-selected'),
        tabindex: a.getAttribute('tabindex'),
      }));
      return {
        tablistContainsNav: tablist.contains(nav),
        filled,
        selectedTabs,
        currentLinks,
        zeroTabs,
        navLinkRoles,
      };
    }, { barId });

    expect(state.tablistContainsNav).toBe(false);
    expect(state.filled).toEqual([expectedId]);
    if (kind === 'link') {
      expect(state.currentLinks).toEqual([expectedId]);
      expect(state.selectedTabs).toEqual([]);
    } else {
      expect(state.selectedTabs).toEqual([expectedId]);
      expect(state.currentLinks).toEqual([]);
    }
    expect(state.zeroTabs.length, `${barId} tablist must keep exactly one tabindex="0"`).toBe(1);
    expect(state.zeroTabs[0].disabled, `${barId} tabindex="0" owner must be enabled`).toBe(false);
    for (const link of state.navLinkRoles) {
      expect(link.role).toBeNull();
      expect(link.ariaSelected).toBeNull();
      expect(link.tabindex).toBeNull();
    }
  };

  // Server renders #mixed-overview selected, but URL requests link key ?mixed_tab=reports (P7).
  // Also #other-mixed-tabs starts with link #other-mixed-gamma active and all buttons tabindex="-1"; sync must give it one enabled tabindex="0".
  await page.goto(`${ORIGIN}/forums/42?mixed_tab=reports`);
  await assertSingleActive('mixed-tabs-bar', 'mixed-reports', 'link');
  await expect(page.locator('#mixed-reports [data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
  // #369: the link is current, so the server-selected button tab's panel must be hidden on load.
  await expect(page.locator('#mixed-pane-overview')).toBeHidden();
  await expect(page.locator('#mixed-pane-details')).toBeHidden();
  await expect(page.locator('#mixed-overview [data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
  await expect(page.locator('#mixed-overview')).toHaveClass(/\btext-ink\b/);
  // Independent second mixed strip stays on its own active link ("gamma") and gets valid roving tabindex="0" on "alpha".
  await assertSingleActive('other-mixed-tabs-bar', 'other-mixed-gamma', 'link');
  await expect(page.locator('#other-mixed-alpha')).toHaveAttribute('tabindex', '0');
  await expect(page.locator('#other-mixed-beta')).toHaveAttribute('tabindex', '-1');
  expect(saves).toEqual([]);

  // Navigate forward in history to a button tab (?mixed_tab=details), then Back to ?mixed_tab=reports, then Forward to ?mixed_tab=details.
  await page.evaluate(() => {
    window.history.pushState({ step: 2 }, '', '/forums/42?mixed_tab=details');
    window.OconecoTabs.sync(document);
  });
  await assertSingleActive('mixed-tabs-bar', 'mixed-details', 'tab');
  await expect(page.locator('#mixed-details [data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
  await expect(page.locator('#mixed-reports [data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
  await expect(page.locator('#mixed-pane-details')).toBeVisible();
  await assertSingleActive('other-mixed-tabs-bar', 'other-mixed-gamma', 'link');

  await page.goBack();
  await assertSingleActive('mixed-tabs-bar', 'mixed-reports', 'link');
  await expect(page.locator('#mixed-details [data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
  await expect(page.locator('#mixed-pane-details')).toBeHidden();
  await expect(page.locator('#mixed-pane-overview')).toBeHidden();
  await expect(page.locator('#mixed-reports [data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
  await assertSingleActive('other-mixed-tabs-bar', 'other-mixed-gamma', 'link');

  await page.goForward();
  await assertSingleActive('mixed-tabs-bar', 'mixed-details', 'tab');
  await assertSingleActive('other-mixed-tabs-bar', 'other-mixed-gamma', 'link');

  // htmx:historyRestore with a link URL key clears the active button tab and highlights the link.
  await page.evaluate(() => {
    window.history.replaceState(null, '', '/forums/42?mixed_tab=settings');
    document.dispatchEvent(new CustomEvent('htmx:historyRestore', { bubbles: true }));
  });
  await assertSingleActive('mixed-tabs-bar', 'mixed-settings', 'link');
  await expect(page.locator('#mixed-settings [data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
  await expect(page.locator('#mixed-details [data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
  await assertSingleActive('other-mixed-tabs-bar', 'other-mixed-gamma', 'link');
  expect(saves).toEqual([]);

  // URL key matching neither half (or disabled) changes nothing on either mixed strip.
  await page.goto(`${ORIGIN}/forums/42?mixed_tab=nonexistent&other_mixed_tab=nonexistent`);
  await assertSingleActive('mixed-tabs-bar', 'mixed-overview', 'tab');
  await assertSingleActive('other-mixed-tabs-bar', 'other-mixed-gamma', 'link');

  await page.goto(`${ORIGIN}/forums/42?mixed_tab=admin`);
  await assertSingleActive('mixed-tabs-bar', 'mixed-overview', 'tab');
  await expect(page.locator('#mixed-admin')).not.toHaveAttribute('aria-current', /.+/);
  expect(saves).toEqual([]);
});

test('mixed strip: OconecoTabs.activate finds keys in either half without navigating and isolates two mixed strips on one page (oconeco-ui#334)', async ({ page }, testInfo) => {
  const { saves } = await setupServer(page, testInfo);
  await page.goto(`${ORIGIN}/forums/42`);

  // Activate a link key via the tablist id ("mixed-tabs") -> clears button tab "overview", highlights "reports", does not navigate.
  const firstCall = await page.evaluate(() => {
    const events = [];
    document.getElementById('mixed-tabs').addEventListener('oconeco:tab-change', (e) => events.push(e.detail));
    const ok = window.OconecoTabs.activate('mixed-tabs', 'reports');
    const disabledLinkOk = window.OconecoTabs.activate('mixed-tabs', 'admin');
    const disabledTabOk = window.OconecoTabs.activate('mixed-tabs', 'locked');
    const missingOk = window.OconecoTabs.activate('mixed-tabs', 'does-not-exist');
    return { ok, disabledLinkOk, disabledTabOk, missingOk, events };
  });
  expect(firstCall.ok).toBe(true);
  expect(firstCall.disabledLinkOk).toBe(false);
  expect(firstCall.disabledTabOk).toBe(false);
  expect(firstCall.missingOk).toBe(false);
  expect(firstCall.events).toEqual([{ stripId: 'mixed-tabs', tab: 'reports', previousTab: 'overview', source: 'api' }]);
  expect(new URL(page.url()).pathname).toBe('/forums/42');
  expect(new URL(page.url()).searchParams.get('mixed_tab')).toBe('reports');
  await expect(page.locator('#mixed-reports')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#mixed-reports')).toHaveClass(/\bbg-accent\b/);
  await expect(page.locator('#mixed-overview')).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('#mixed-overview')).not.toHaveClass(/\bbg-accent\b/);
  // #369: activating a link hides the previous button tab's panel.
  await expect(page.locator('#mixed-pane-overview')).toBeHidden();
  await expect(page.locator('#mixed-pane-details')).toBeHidden();
  expect(await page.locator('#mixed-tabs-bar .bg-accent').count()).toBe(1);
  // Second mixed strip ("other-mixed-tabs") and plain strips remain completely unaffected.
  await expect(page.locator('#other-mixed-gamma')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#other-mixed-gamma')).toHaveClass(/\bbg-accent\b/);
  await expect(page.locator('#tab-content')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#nav-saved')).toHaveAttribute('aria-current', 'page');

  // Activate a button key via the tablist id -> clears nav link "reports", highlights "details".
  const secondCall = await page.evaluate(() => {
    const events = [];
    document.getElementById('mixed-tabs').addEventListener('oconeco:tab-change', (e) => events.push(e.detail));
    const ok = window.OconecoTabs.activate('mixed-tabs', 'details');
    return { ok, events };
  });
  expect(secondCall.ok).toBe(true);
  expect(secondCall.events).toEqual([{ stripId: 'mixed-tabs', tab: 'details', previousTab: 'reports', source: 'api' }]);
  await expect(page.locator('#mixed-details')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#mixed-details')).toHaveClass(/\bbg-accent\b/);
  await expect(page.locator('#mixed-pane-details')).toBeVisible();
  await expect(page.locator('#mixed-reports')).not.toHaveAttribute('aria-current', /.+/);
  await expect(page.locator('#mixed-reports')).not.toHaveClass(/\bbg-accent\b/);
  expect(await page.locator('#mixed-tabs-bar .bg-accent').count()).toBe(1);
  expect(saves).toEqual([]);

  // Click button tab "alpha" on the second mixed strip (#other-mixed-tabs, paired by id/-nav without data-tabs-group):
  // clears its own active link "gamma" without affecting #mixed-tabs ("details" stays active).
  await page.click('#other-mixed-alpha');
  await expect(page.locator('#other-mixed-alpha')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#other-mixed-alpha')).toHaveClass(/\bbg-accent\b/);
  await expect(page.locator('#other-mixed-alpha [data-tab-badge]')).toHaveClass(/\btext-accent-ink\b/);
  await expect(page.locator('#other-mixed-gamma')).not.toHaveAttribute('aria-current', /.+/);
  await expect(page.locator('#other-mixed-gamma')).not.toHaveClass(/\bbg-accent\b/);
  await expect(page.locator('#other-mixed-gamma [data-tab-badge]')).toHaveClass(/\btext-ink-muted\b/);
  expect(await page.locator('#other-mixed-tabs-bar .bg-accent').count()).toBe(1);

  // First mixed strip still untouched on "details".
  await expect(page.locator('#mixed-details')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#mixed-details')).toHaveClass(/\bbg-accent\b/);
  expect(await page.locator('#mixed-tabs-bar .bg-accent').count()).toBe(1);

  // Activate a link key on the second mixed strip via OconecoTabs.activate('other-mixed-tabs', 'delta') -> does not touch #mixed-tabs.
  const otherOk = await page.evaluate(() => window.OconecoTabs.activate('other-mixed-tabs', 'delta'));
  expect(otherOk).toBe(true);
  await expect(page.locator('#other-mixed-delta')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#other-mixed-alpha')).toHaveAttribute('aria-selected', 'false');
  await expect(page.locator('#other-mixed-alpha')).not.toHaveClass(/\bbg-accent\b/);
  expect(await page.locator('#other-mixed-tabs-bar .bg-accent').count()).toBe(1);
  await expect(page.locator('#mixed-details')).toHaveAttribute('aria-selected', 'true');
  expect(await page.locator('#mixed-tabs-bar .bg-accent').count()).toBe(1);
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
