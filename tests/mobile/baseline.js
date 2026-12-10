// The mobile-safe baseline checks (policy P1, rules 1, 2, 3, 5, 6; oconeco-ui#74).
// Pure functions over a Playwright `page`: each returns a list of violation strings, empty = pass.
// Rules 4, 7, 8 (sticky table column, dialog height, detail-panel stacking) have no generic
// selector, so they stay on the manual checklist in docs/mobile-baseline.md.

/** The two phone/tablet sizes every page is loaded at (both are below the `lg` 1024px breakpoint). */
const VIEWPORTS = [
  { name: 'phone-390x844', width: 390, height: 844 },
  { name: 'tablet-768x1024', width: 768, height: 1024 },
];

/** Context options that make Chrome behave like a touch phone (pointer: coarse, hover: none). */
const TOUCH_CONTEXT = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 };

/** Rule 1: viewport meta is device-width and does not block zoom (WCAG 1.4.4). */
async function checkViewportMeta(page) {
  const content = await page.evaluate(() => {
    const m = document.querySelector('meta[name="viewport"]');
    return m ? m.getAttribute('content') : null;
  });
  if (content === null) return ['rule 1: no <meta name="viewport">'];
  const out = [];
  const c = content.replace(/\s+/g, '').toLowerCase();
  if (!/width=device-width/.test(c)) out.push(`rule 1: viewport lacks width=device-width (${content})`);
  if (/maximum-scale=1(\.0)?(,|$)/.test(c) || /user-scalable=(no|0)/.test(c)) {
    out.push(`rule 1: viewport blocks zoom (${content})`);
  }
  return out;
}

/** Rule 2: no page-level horizontal scroll. Names the widest offending elements to make the failure actionable. */
async function checkNoHorizontalScroll(page) {
  const r = await page.evaluate(() => {
    const de = document.documentElement;
    const over = de.scrollWidth - window.innerWidth;
    if (over <= 0) return { over: 0, culprits: [] };
    const culprits = [];
    for (const el of document.body.querySelectorAll('*')) {
      const b = el.getBoundingClientRect();
      if (b.width > 0 && b.right > window.innerWidth + 1) {
        // Skip anything inside an element that scrolls on its own: that is the intended pattern.
        let p = el.parentElement, contained = false;
        while (p && p !== document.body) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') { contained = true; break; }
          p = p.parentElement;
        }
        if (contained) continue;
        const id = el.id ? '#' + el.id : '';
        const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
        culprits.push(`${el.tagName.toLowerCase()}${id}${cls} (right edge ${Math.round(b.right)}px)`);
        if (culprits.length >= 5) break;
      }
    }
    return { over, culprits };
  });
  if (r.over <= 0) return [];
  return [`rule 2: page scrolls sideways by ${r.over}px; widest: ${r.culprits.join(', ') || 'unknown (scrollWidth only)'}`];
}

/** Rule 6: text inputs are at least 16px, or iOS zooms the page on focus. */
async function checkInputFontSize(page) {
  const small = await page.evaluate(() => {
    const out = [];
    const sel = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]):not([type=submit]):not([type=button]), select, textarea';
    for (const el of document.querySelectorAll(sel)) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue; // hidden
      const px = parseFloat(getComputedStyle(el).fontSize);
      if (px < 16) out.push(`${el.tagName.toLowerCase()}${el.name ? '[name=' + el.name + ']' : ''} ${px}px`);
    }
    return out;
  });
  return small.length ? [`rule 6: inputs under 16px font: ${small.slice(0, 5).join(', ')}`] : [];
}

/**
 * Rule 5 (touch): the nav toggle and sidebar links have a >= 44x44 hit area under a coarse pointer.
 * Needs a context created with TOUCH_CONTEXT, otherwise (pointer: coarse) does not match and this
 * reports it rather than passing silently.
 */
async function checkTouchTargets(page, nav) {
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  if (!coarse) return ['rule 5: (pointer: coarse) does not match; run the check in a context made with TOUCH_CONTEXT'];
  const out = [];
  const measure = async (selector, label, openFirst) => {
    const loc = page.locator(selector);
    const n = await loc.count();
    for (let i = 0; i < Math.min(n, 12); i++) {
      const box = await loc.nth(i).boundingBox();
      if (!box) continue;
      if (box.width < 43.5 || box.height < 43.5) out.push(`rule 5: ${label} ${Math.round(box.width)}x${Math.round(box.height)}px (need 44x44): ${selector}[${i}]`);
    }
  };
  if (nav.toggle) await measure(nav.toggle, 'nav toggle');
  if (nav.links) {
    await openDrawer(page, nav);
    await measure(nav.links, 'nav link');
    await closeDrawer(page, nav);
  }
  return out;
}

const isOpen = async (page, nav) => {
  const sidebar = page.locator(nav.sidebar).first();
  if (!(await sidebar.isVisible())) return false;
  const box = await sidebar.boundingBox();
  // Off-canvas drawers are usually translated out of view and still "visible" to Playwright: check geometry.
  return !!box && box.x + box.width > 1 && box.x < page.viewportSize().width - 1;
};
const TAP = { timeout: 3000 };
async function openDrawer(page, nav) { if (!(await isOpen(page, nav))) { await page.locator(nav.toggle).first().tap(TAP); await page.waitForTimeout(350); } }
async function closeDrawer(page, nav) { if (await isOpen(page, nav)) { await page.keyboard.press('Escape'); await page.waitForTimeout(350); } }

/**
 * Rule 3: below lg the sidebar is a drawer. Closed on load; the toggle opens it; Esc closes it;
 * a backdrop tap closes it; following a link closes it (checked when nav.links gives a same-origin link).
 * `nav` = { toggle, sidebar, backdrop, links? } as CSS selectors.
 */
async function checkDrawer(page, nav) {
  try { return await checkDrawerInner(page, nav); }
  catch (e) { return [`rule 3: drawer interaction failed (${String(e.message).split('\n')[0]})`]; }
}
async function checkDrawerInner(page, nav) {
  const out = [];
  if (!nav || !nav.toggle || !nav.sidebar) return ['rule 3: config has no nav.toggle / nav.sidebar selectors'];
  if (!(await page.locator(nav.toggle).first().isVisible())) return [`rule 3: nav toggle ${nav.toggle} is not visible below lg`];
  if (await isOpen(page, nav)) out.push('rule 3: drawer is already open on load');
  await page.locator(nav.toggle).first().tap(TAP);
  await page.waitForTimeout(350);
  if (!(await isOpen(page, nav))) return [...out, 'rule 3: toggle did not open the drawer'];
  if (nav.backdrop && !(await page.locator(nav.backdrop).first().isVisible())) out.push(`rule 3: backdrop ${nav.backdrop} not visible while open`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(350);
  if (await isOpen(page, nav)) out.push('rule 3: Esc did not close the drawer');
  if (nav.backdrop) {
    await page.locator(nav.toggle).first().tap(TAP);
    await page.waitForTimeout(350);
    const vw = page.viewportSize().width;
    const sb = await page.locator(nav.sidebar).first().boundingBox();
    // Tap the backdrop where the drawer is not covering it (right of the drawer).
    const x = Math.min(vw - 4, (sb ? sb.x + sb.width : 0) + 8);
    await page.touchscreen.tap(x, 200);
    await page.waitForTimeout(350);
    if (await isOpen(page, nav)) out.push('rule 3: backdrop tap did not close the drawer');
  }
  if (nav.links) {
    await openDrawer(page, nav);
    const link = page.locator(`${nav.links}[href]:not([href^="#"]):not([target=_blank])`).first();
    if (await link.count()) {
      await Promise.all([page.waitForLoadState('load').catch(() => {}), link.tap(TAP)]);
      await page.waitForTimeout(350);
      if (await isOpen(page, nav)) out.push('rule 3: drawer still open after navigating');
    }
  }
  return out;
}

/**
 * Header pinning variants (oconeco-ui#197, an experiment; opt in with `"headerPin": true` in the
 * config, or `opts.headerPin`). For each of `always`, `scroll`, `large`: set `<html data-header>`,
 * scroll down 600px, then back up 50px, and check where the `[data-site-header]` element is:
 *   below lg  always: pinned both times | scroll, large: out of view after the 600px down, back at
 *             the top (and the nav toggle reachable) after 50px up
 *   at lg+    always, large: pinned both times | scroll: scrolls with the page (never pinned)
 * Needs the app to have adopted the fragment: the header marked `data-site-header` and
 * `header-pin.css` + `header-pin.js` loaded. A page too short to scroll 650px has nothing to
 * check and passes. Violations are prefixed `header-pin:` (these are not one of the eight P1 rules).
 */
async function checkHeaderPin(page, nav) {
  const H = '[data-site-header]';
  if (!(await page.locator(H).count())) {
    return ['header-pin: no [data-site-header] element (mark the app header; see docs/oconeco-ui-lib.md "Header pinning")'];
  }
  const room = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  if (room < 650) return [];
  const out = [];
  const wide = await page.evaluate(() => window.innerWidth >= 1024);
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const rect = () => page.locator(H).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
  // The slide takes 0.2s: wait until the header stops moving, up to 1s.
  const settled = async () => {
    let prev = null;
    for (let i = 0; i < 20; i++) {
      const r = await rect();
      if (prev && Math.abs(r.top - prev.top) < 0.5) return r;
      prev = r;
      await page.waitForTimeout(50);
    }
    return prev;
  };
  const scrollTo = async (y) => { await page.evaluate((to) => window.scrollTo(0, to), y); await frames(); };
  const was = await page.evaluate(() => document.documentElement.getAttribute('data-header'));
  const WANT = wide
    ? { always: ['pinned', 'pinned'], scroll: ['scrolls', 'scrolls'], large: ['pinned', 'pinned'] }
    : { always: ['pinned', 'pinned'], scroll: ['away', 'pinned'], large: ['away', 'pinned'] };
  const describe = (r) => (Math.abs(r.top) < 1 ? 'pinned' : r.bottom <= 0.5 ? 'out of view' : `at top ${Math.round(r.top)}px`);
  const matches = (want, r) => (want === 'pinned' ? Math.abs(r.top) < 1 : want === 'away' || want === 'scrolls' ? r.bottom <= 0.5 : false);
  try {
    for (const variant of ['always', 'scroll', 'large']) {
      await page.evaluate((v) => { document.documentElement.setAttribute('data-header', v); window.scrollTo(0, 0); }, variant);
      await frames();
      await page.waitForTimeout(60);
      const [afterDown, afterUp] = WANT[variant];
      await scrollTo(600);
      const down = await settled();
      if (!matches(afterDown, down)) out.push(`header-pin: data-header=${variant} at ${wide ? 'lg+' : 'phone'} width: after scrolling down 600px the header is ${describe(down)} (want ${afterDown})`);
      await scrollTo(550);
      const up = await settled();
      const upOk = afterUp === 'scrolls' ? up.bottom <= 0.5 && Math.abs(up.top + 550) < 1.5 : matches(afterUp, up);
      if (!upOk) out.push(`header-pin: data-header=${variant} at ${wide ? 'lg+' : 'phone'} width: after scrolling back up 50px the header is ${describe(up)} (want ${afterUp})`);
      if (!wide && afterUp === 'pinned' && nav && nav.toggle) {
        const box = await page.locator(nav.toggle).first().boundingBox().catch(() => null);
        if (!box || box.y < -1 || box.y + box.height > (await page.viewportSize()).height) {
          out.push(`header-pin: data-header=${variant}: nav toggle ${nav.toggle} is not on screen after scrolling up 50px`);
        }
      }
    }
  } finally {
    await page.evaluate((v) => { if (v === null) document.documentElement.removeAttribute('data-header'); else document.documentElement.setAttribute('data-header', v); window.scrollTo(0, 0); }, was);
  }
  return out;
}

/** Run the checks that apply at this viewport. `opts.nav` enables rules 3 and 5; `opts.skip` is a list of rule numbers to skip for a page. `opts.headerPin` adds the header pinning check (#197). */
async function checkPage(page, opts = {}) {
  const skip = new Set((opts.skip || []).map(String));
  const run = async (n, fn) => (skip.has(String(n)) ? [] : fn());
  const startUrl = page.url();
  const v = [];
  v.push(...(await run(1, () => checkViewportMeta(page))));
  v.push(...(await run(2, () => checkNoHorizontalScroll(page))));
  v.push(...(await run(6, () => checkInputFontSize(page))));
  if (opts.nav) {
    v.push(...(await run(3, () => checkDrawer(page, opts.nav))));
    // A broken drawer can be left open and cover the toggle, and the link-follow step may have left
    // the page: return to the page under test for a clean load before rule 5.
    if (!skip.has('3')) await page.goto(startUrl);
    v.push(...(await run(5, () => checkTouchTargets(page, opts.nav).catch((e) => [`rule 5: touch measurement failed (${String(e.message).split('\n')[0]})`]))));
  }
  if (opts.headerPin) v.push(...(await run('header-pin', () => checkHeaderPin(page, opts.nav).catch((e) => [`header-pin: check failed (${String(e.message).split('\n')[0]})`]))));
  return v;
}

module.exports = { VIEWPORTS, TOUCH_CONTEXT, checkPage, checkViewportMeta, checkNoHorizontalScroll, checkInputFontSize, checkTouchTargets, checkDrawer, checkHeaderPin };
