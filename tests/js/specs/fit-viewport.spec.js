const { test, expect } = require('@playwright/test');
const { fixtureUrl } = require('./helpers');

// oconeco-ui#194: panels open at their optimal height, capped at 95% of the window; the primary
// table is held to ~90% of the space below its top. Runs in Chrome and Firefox (see the config).

let pageErrors;
test.beforeEach(({ page }) => {
  pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const SIZES = [{ width: 1280, height: 800 }, { width: 1920, height: 1080 }];

async function open(page, testInfo, size) {
  await page.setViewportSize(size);
  await page.goto(fixtureUrl('fit-viewport.html', testInfo));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// Height of the whole section and of its body.
const box = (page, id) => page.evaluate((i) => {
  const s = document.getElementById(i);
  const b = s.querySelector('[data-panel-body]');
  return { section: s.offsetHeight, body: b.offsetHeight, top: s.getBoundingClientRect().top + window.scrollY,
           scrolls: b.scrollHeight > b.clientHeight, pageScroll: document.documentElement.scrollHeight };
}, id);

for (const size of SIZES) {
  test.describe(`${size.width}x${size.height}`, () => {
    test('long text stops at 95% of the window and scrolls inside', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const b = await box(page, 'text');
      expect(b.section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
      expect(b.section).toBeGreaterThan(size.height * 0.9); // fills up to the cap, not less
      expect(b.scrolls).toBe(true);
    });

    test('short text keeps its natural height: no cap, no blank space', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const b = await box(page, 'short');
      expect(b.body).toBeLessThan(100);
      expect(b.scrolls).toBe(false);
    });

    test('the primary table fills ~90% of the space below its top, rows scroll inside', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const r = await page.evaluate(() => {
        const s = document.getElementById('primary');
        const rect = s.getBoundingClientRect();
        const scroll = s.querySelector('[data-oc-scroll]');
        const pager = s.querySelector('.pager').getBoundingClientRect();
        return { top: rect.top, height: rect.height, bottom: rect.bottom, vh: window.innerHeight,
                 inner: scroll.scrollHeight > scroll.clientHeight, pagerBottom: pager.bottom };
      });
      const free = r.vh - r.top;
      expect(r.height / free).toBeGreaterThan(0.8);
      expect(r.height / free).toBeLessThanOrEqual(0.9);
      expect(r.inner).toBe(true);                    // the table, not the card, scrolls
      expect(r.pagerBottom).toBeLessThanOrEqual(r.vh); // pager stays in view
    });

    test('a primary table that starts below the fold is not squashed', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      await page.evaluate(() => {
        const spacer = document.createElement('div');
        spacer.style.height = (window.innerHeight + 200) + 'px';
        document.querySelector('main').prepend(spacer);
        window.dispatchEvent(new Event('resize'));
      });
      await expect.poll(async () => (await box(page, 'primary')).section).toBeGreaterThan(size.height * 0.5);
      const b = await box(page, 'primary');
      expect(b.section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
    });

    test('a later table gets the 95% cap only', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const b = await box(page, 'second');
      expect(b.section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
    });

    // oconeco-ui#339: a saved height is still the viewer's own (no automatic fit replaces it), but what is
    // drawn never outgrows this window; the stored 1500px stays on the element and a taller window shows it.
    test('a saved height taller than the window is trimmed to it on load, and kept', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const b = await box(page, 'saved');
      expect(b.section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
      expect(b.body).toBeGreaterThan(size.height * 0.5);
      expect(await page.evaluate(() => document.querySelector('#saved-body').style.height)).toBe('1500px');
      await page.setViewportSize({ width: size.width, height: 2400 });
      await expect.poll(async () => (await box(page, 'saved')).body).toBeGreaterThan(1400);
    });

    test('data-fit-viewport="true" (panel.html default) fits, while data-fit-viewport="false" opts out', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const optout = await page.evaluate(() => {
        const b = document.querySelector('#optout [data-panel-body]');
        return { body: b.offsetHeight, maxHeight: b.style.maxHeight };
      });
      expect(optout.maxHeight).toBe('');
      expect(optout.body).toBeGreaterThan(size.height);

      // Verify exact `data-fit-viewport="true"` markup (as rendered by oconeco/panel by default) fits on swap.
      await page.evaluate(() => {
        const host = document.createElement('div');
        const paras = Array.from({ length: 80 }, (_, i) => '<p>Paragraph ' + i + '.</p>').join('');
        host.innerHTML = '<section id="default-fit" data-panel data-fit-viewport="true">' +
          '<div data-panel-band><button type="button" data-panel-toggle aria-expanded="true" aria-controls="default-fit-body">v</button><h2>Default</h2></div>' +
          '<div id="default-fit-body" data-panel-body style="resize: vertical; overflow: auto">' + paras + '</div></section>';
        document.querySelector('main').appendChild(host.firstChild);
        window.htmx.trigger(document.getElementById('default-fit'), 'htmx:load');
      });
      await expect.poll(async () => (await box(page, 'default-fit')).section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
      expect((await box(page, 'default-fit')).scrolls).toBe(true);
    });

    test('a dragged height beats the cap and is saved, the automatic one is not', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      await page.evaluate(() => {
        window.__saves = [];
        window.fetch = (u, o) => { window.__saves.push(JSON.parse(o.body)); return Promise.resolve({}); };
        const m = document.createElement('meta'); m.name = 'oconeco-panel-prefs-url'; m.content = '/p'; document.head.appendChild(m);
      });
      const saves = await page.evaluate(() => {
        const b = document.getElementById('text-body');
        const r = b.getBoundingClientRect();
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.right - 4, clientY: r.bottom - 4 }));
        b.style.height = (window.innerHeight * 1.5) + 'px'; // what the browser's handle would do
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        window.dispatchEvent(new Event('resize'));
        return window.__saves;
      });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      expect(saves.length).toBe(1);
      expect(saves[0].panelId).toBe('text');
      const b = await box(page, 'text');
      expect(b.body).toBeGreaterThan(size.height * 1.2); // the cap no longer applies
    });

    test('a click on the resize corner of a fitted panel changes and saves nothing', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const r = await page.evaluate(() => {
        window.__saves = [];
        window.fetch = (u, o) => { window.__saves.push(JSON.parse(o.body)); return Promise.resolve({}); };
        const m = document.createElement('meta'); m.name = 'oconeco-panel-prefs-url'; m.content = '/p'; document.head.appendChild(m);
        const b = document.getElementById('text-body');
        const before = b.offsetHeight, rect = b.getBoundingClientRect();
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: rect.right - 4, clientY: rect.bottom - 4 }));
        const during = b.offsetHeight;
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        return { before, during, after: b.offsetHeight, inline: b.style.height, saves: window.__saves };
      });
      expect(Math.abs(r.during - r.before)).toBeLessThanOrEqual(2); // rounding only, not a jump to the content height
      expect(r.after).toBe(r.before);
      expect(r.inline).toBe('');
      expect(r.saves).toEqual([]);
    });

    test('resizing the window refits an automatic panel', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      await page.setViewportSize({ width: size.width, height: 600 });
      // The refit is debounced, so wait for it rather than for a fixed number of frames.
      await expect.poll(async () => (await box(page, 'text')).section).toBeLessThanOrEqual(570 + 1);
    });

    // A refit (window resize, fold, htmx swap) must not move a panel the viewer has scrolled. Two
    // kinds of scroller: a text panel's body, and the real table scroller ([data-oc-scroll], the
    // element table.html renders; the fixture uses that markup, not a stand-in).
    const settle = (page) => page.evaluate(() => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 250)));
    const SCROLLERS = [
      { name: 'a long text panel', sel: '#text-body', panel: 'text', foldSiblings: ['short', 'primary'] },
      { name: 'a tall table', sel: '#primary [data-oc-scroll]', panel: 'primary', foldSiblings: ['short', 'text'] },
    ];

    for (const sc of SCROLLERS) {
      const scrolledHalf = (page) => page.evaluate((sel) => {
        const b = document.querySelector(sel);
        b.scrollTop = Math.floor((b.scrollHeight - b.clientHeight) / 2);
        return b.scrollTop;
      }, sc.sel);
      const top = (page) => page.evaluate((sel) => document.querySelector(sel).scrollTop, sc.sel);
      const expectAt = async (page, before) => {
        await expect.poll(() => top(page)).toBeGreaterThan(before - 2);
        await expect.poll(() => top(page)).toBeLessThan(before + 2);
      };

      test(`resizing the window keeps ${sc.name} scrolled where it was`, async ({ page }, testInfo) => {
        await open(page, testInfo, size);
        const before = await scrolledHalf(page);
        expect(before).toBeGreaterThan(100);
        const h = (await box(page, sc.panel)).section;
        await page.setViewportSize({ width: size.width, height: size.height - 150 });
        await expect.poll(async () => (await box(page, sc.panel)).section).toBeLessThan(h); // the refit ran
        await settle(page);
        await expectAt(page, before);
      });

      test(`folding and unfolding a sibling panel keeps ${sc.name} scrolled where it was`, async ({ page }, testInfo) => {
        await open(page, testInfo, size);
        const before = await scrolledHalf(page);
        expect(before).toBeGreaterThan(100);
        for (const id of sc.foldSiblings) {
          await page.locator(`#${id} [data-panel-toggle]`).click();
          await expect(page.locator(`#${id} [data-panel-body]`)).toBeHidden();
          await settle(page);
          await expectAt(page, before);
          await page.locator(`#${id} [data-panel-toggle]`).click();
          await expect(page.locator(`#${id} [data-panel-body]`)).toBeVisible();
          await settle(page);
          await expectAt(page, before);
        }
      });

      test(`an htmx swap of a sibling fragment keeps ${sc.name} scrolled where it was`, async ({ page }, testInfo) => {
        await open(page, testInfo, size);
        const before = await scrolledHalf(page);
        expect(before).toBeGreaterThan(100);
        // file:// has no server to answer a request, so do what htmx does after a swap: replace the
        // sibling's content, then fire htmx:load on it (the event htmx.onLoad listens to).
        await page.evaluate(() => {
          const target = document.getElementById('short-body');
          target.innerHTML = '<p>Swapped in.</p><p>' + 'More swapped text. '.repeat(400) + '</p>';
          window.htmx.trigger(target, 'htmx:load');
        });
        await expect(page.locator('#short-body')).toContainText('Swapped in.');
        await settle(page);
        await expectAt(page, before);
      });
    }

    // The three specs above pass even with the restore code deleted: neither Chrome nor Firefox
    // snaps a flex-sized scroller when its panel's max-height changes. So this one forces the snap
    // (the panel body's max-height setter zeroes the real table scroller, as an engine that reset
    // scroll on a cap change would) and requires the refit to put it back. It is what proves the
    // restore finds the scroller table.html really renders ([data-oc-scroll]).
    test('a refit puts back a table scroller the engine reset on a cap change', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const before = await page.evaluate(() => {
        const sc = document.querySelector('#primary [data-oc-scroll]');
        sc.scrollTop = Math.floor((sc.scrollHeight - sc.clientHeight) / 2);
        const body = document.querySelector('#primary-body');
        const real = body.style;
        // A proxy over the body's style: writing max-height zeroes the table scroller afterwards.
        const proxy = new Proxy(real, {
          get(t, k) { const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; },
          set(t, k, v) { t[k] = v; if (k === 'maxHeight') sc.scrollTop = 0; return true; },
        });
        Object.defineProperty(body, 'style', { configurable: true, get() { return proxy; } });
        return sc.scrollTop;
      });
      expect(before).toBeGreaterThan(100);
      const h = (await box(page, 'primary')).section;
      await page.setViewportSize({ width: size.width, height: size.height - 150 });
      await expect.poll(async () => (await box(page, 'primary')).section).toBeLessThan(h); // the cap changed
      await settle(page);
      const after = await page.evaluate(() => document.querySelector('#primary [data-oc-scroll]').scrollTop);
      expect(Math.abs(after - before)).toBeLessThan(2);
    });

    test('a table inside a wrapper div, body with no overflow class: last row and pager stay reachable', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const info = await page.evaluate(() => {
        const b = document.querySelector('#wrapped [data-panel-body]');
        return { overflowY: getComputedStyle(b).overflowY, capped: b.style.maxHeight !== '',
                 scrolls: b.scrollHeight > b.clientHeight };
      });
      expect(info.capped).toBe(true);
      expect(info.scrolls).toBe(true);
      expect(info.overflowY).toBe('auto');
      // Bring the end of the content into view the way a person would (scroll the body), then both
      // the last row and the pager must lie inside the body's visible box.
      const reach = await page.evaluate(() => {
        const b = document.querySelector('#wrapped [data-panel-body]');
        b.scrollTop = b.scrollHeight;
        const sc = document.querySelector('#wrapped [data-oc-scroll]');
        sc.scrollTop = sc.scrollHeight;
        const box = b.getBoundingClientRect();
        const inside = (el) => { const r = el.getBoundingClientRect(); return r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && r.height > 0; };
        const rows = document.querySelectorAll('#wrapped tbody tr');
        return { lastRow: inside(rows[rows.length - 1]), pager: inside(document.querySelector('#wrapped .pager')) };
      });
      expect(reach.lastRow).toBe(true);
      expect(reach.pager).toBe(true);
      await expect(page.locator('#wrapped tbody tr').last()).toBeVisible();
      await expect(page.locator('#wrapped .pager')).toBeVisible();
    });

    test('an opted-out nested panel (panelfit false, no data-fit-viewport) inside a fitted outer panel is not treated as fitted (#280)', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const outer = await box(page, 'outer-fit');
      expect(outer.section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
      expect(outer.scrolls).toBe(true);

      const initialInner = await page.evaluate(() => {
        const b = document.getElementById('nested-optout-body');
        return { body: b.offsetHeight, maxHeight: b.style.maxHeight };
      });
      expect(initialInner.maxHeight).toBe('');
      expect(initialInner.body).toBeGreaterThan(size.height);

      const drag = await page.evaluate(() => {
        window.__saves = [];
        window.fetch = (u, o) => { window.__saves.push(JSON.parse(o.body)); return Promise.resolve({}); };
        const m = document.createElement('meta'); m.name = 'oconeco-panel-prefs-url'; m.content = '/p'; document.head.appendChild(m);
        const b = document.getElementById('nested-optout-body');
        // An opted-out caller with its own inline max-height must not lose it or get pinned/fitUser
        // when dragged inside a fitted outer panel.
        b.style.maxHeight = '320px';
        const r = b.getBoundingClientRect();
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.right - 4, clientY: r.bottom - 4 }));
        const pinnedHeightOnDown = b.style.height;
        b.style.height = '260px';
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        return {
          pinnedHeightOnDown,
          fitUser: b.dataset.fitUser,
          maxHeightAfter: b.style.maxHeight,
          saves: window.__saves,
        };
      });
      expect(drag.pinnedHeightOnDown).toBe('');
      expect(drag.fitUser).toBeUndefined();
      expect(drag.maxHeightAfter).toBe('320px');
      expect(drag.saves).toEqual([{ panelId: 'nested-optout', heightPx: 261 }]);
    });

    test('a non-table fitted wrapper panel does not steal the 90% primary-table cap from its nested fitted table panel (#280)', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      // Both #nested-wrap and #nested-table start below #primary with the 95% non-primary cap, so
      // wait two animation frames after oconeco:panel-toggle's queueFit() rAF before reading layout.
      await page.evaluate(() => {
        document.querySelector('main').prepend(document.getElementById('nested-wrap'));
        document.dispatchEvent(new CustomEvent('oconeco:panel-toggle'));
        return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      });
      const wrap = await box(page, 'nested-wrap');
      expect(wrap.section).toBeGreaterThan(size.height * 0.91);
      expect(wrap.section).toBeLessThanOrEqual(Math.floor(size.height * 0.95) + 1);
      expect(wrap.scrolls).toBe(true);

      const nested = await page.evaluate(() => {
        const s = document.getElementById('nested-table');
        const rect = s.getBoundingClientRect();
        const scroll = s.querySelector('[data-oc-scroll]');
        return {
          top: rect.top + window.scrollY,
          height: rect.height,
          vh: window.innerHeight,
          innerScrolls: scroll.scrollHeight > scroll.clientHeight,
        };
      });
      const free = nested.vh - nested.top;
      expect(nested.height / free).toBeGreaterThan(0.8);
      expect(nested.height / free).toBeLessThanOrEqual(0.9);
      expect(nested.innerScrolls).toBe(true);
    });

    test('scrolling a fitted wrapper panel does not change its nested primary table cap on refit (#280)', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const before = await page.evaluate(async () => {
        document.querySelector('main').prepend(document.getElementById('nested-wrap'));
        document.dispatchEvent(new CustomEvent('oconeco:panel-toggle'));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return document.getElementById('nested-table-body').style.maxHeight;
      });
      expect(before).not.toBe('');

      const afterWrapperScroll = await page.evaluate(async () => {
        const wrapBody = document.getElementById('nested-wrap-body');
        wrapBody.scrollTop = Math.floor((wrapBody.scrollHeight - wrapBody.clientHeight) / 2);
        document.dispatchEvent(new CustomEvent('oconeco:panel-toggle'));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return {
          wrapScrollTop: wrapBody.scrollTop,
          maxHeight: document.getElementById('nested-table-body').style.maxHeight,
        };
      });
      expect(afterWrapperScroll.wrapScrollTop).toBeGreaterThan(50);
      expect(afterWrapperScroll.maxHeight).toBe(before);

      // Scrolling the document at the same time must not double-count html/body scrollTop.
      const afterBothScrolled = await page.evaluate(async () => {
        window.scrollTo(0, 120);
        document.dispatchEvent(new CustomEvent('oconeco:panel-toggle'));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return {
          winScrollY: window.scrollY,
          maxHeight: document.getElementById('nested-table-body').style.maxHeight,
        };
      });
      expect(afterBothScrolled.winScrollY).toBe(120);
      expect(afterBothScrolled.maxHeight).toBe(before);
    });

    test('dragging a nested panel resize grip within 24px of the outer body corner does not pin, clamp, or save the outer panel (#324)', async ({ page }, testInfo) => {
      await open(page, testInfo, size);
      const result = await page.evaluate(() => {
        window.__saves = [];
        window.fetch = (u, o) => { window.__saves.push(JSON.parse(o.body)); return Promise.resolve({}); };
        const m = document.createElement('meta'); m.name = 'oconeco-panel-prefs-url'; m.content = '/p'; document.head.appendChild(m);

        const outer = document.getElementById('outer-grip-body');
        const inner = document.getElementById('inner-grip-body');
        const outerRect1 = outer.getBoundingClientRect();
        const innerRect1 = inner.getBoundingClientRect();
        const press1 = { x: innerRect1.right - 4, y: innerRect1.bottom - 4 };
        const distFromOuterCorner = {
          dx: outerRect1.right - press1.x,
          dy: outerRect1.bottom - press1.y,
        };

        // 1. Shrink the nested panel via its bottom-right grip (event.target === inner body).
        inner.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: press1.x, clientY: press1.y }));
        const outerHeightDuringShrink = outer.style.height;
        inner.style.height = '180px';
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        const afterShrink = {
          outerInlineHeight: outer.style.height,
          outerFitUser: outer.dataset.fitUser,
          outerOffsetHeight: outer.offsetHeight,
          saves: [...window.__saves],
        };

        // 2. Grow the nested panel back up (dispatching on a child inside inner body to exercise
        //    closest('[data-panel-body]') traversal); outer must expand with it, not pin or clamp.
        const innerRect2 = inner.getBoundingClientRect();
        inner.lastElementChild.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, clientX: innerRect2.right - 4, clientY: innerRect2.bottom - 4,
        }));
        const outerHeightDuringGrow = outer.style.height;
        inner.style.height = '320px';
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        const afterGrow = {
          outerInlineHeight: outer.style.height,
          outerFitUser: outer.dataset.fitUser,
          outerOffsetHeight: outer.offsetHeight,
          saves: [...window.__saves],
        };

        // 3. Dragging the outer body's own resize corner directly still resizes and saves the outer panel.
        const outerRect3 = outer.getBoundingClientRect();
        outer.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, clientX: outerRect3.right - 4, clientY: outerRect3.bottom - 4,
        }));
        outer.style.height = '260px';
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        const afterOuterDrag = {
          outerFitUser: outer.dataset.fitUser,
          saves: [...window.__saves],
        };

        return {
          distFromOuterCorner,
          outerHeightDuringShrink,
          afterShrink,
          outerHeightDuringGrow,
          afterGrow,
          afterOuterDrag,
        };
      });

      // Precondition: the nested grip press really was inside the outer body's 24x24 handle zone.
      expect(result.distFromOuterCorner.dx).toBeGreaterThan(0);
      expect(result.distFromOuterCorner.dx).toBeLessThan(24);
      expect(result.distFromOuterCorner.dy).toBeGreaterThan(0);
      expect(result.distFromOuterCorner.dy).toBeLessThan(24);

      expect(result.outerHeightDuringShrink).toBe('');
      expect(result.afterShrink.outerInlineHeight).toBe('');
      expect(result.afterShrink.outerFitUser).toBeUndefined();
      expect(result.afterShrink.saves).toEqual([{ panelId: 'inner-grip', heightPx: 181 }]);

      expect(result.outerHeightDuringGrow).toBe('');
      expect(result.afterGrow.outerInlineHeight).toBe('');
      expect(result.afterGrow.outerFitUser).toBeUndefined();
      expect(result.afterGrow.outerOffsetHeight).toBeGreaterThan(result.afterShrink.outerOffsetHeight + 120);
      expect(result.afterGrow.saves).toEqual([
        { panelId: 'inner-grip', heightPx: 181 },
        { panelId: 'inner-grip', heightPx: 321 },
      ]);

      // oconeco-ui#339: the outer panel's content fits under the cap, so it is natural height with no grip:
      // a press on its corner starts nothing. (A scrolling panel's own grip is covered by 'a dragged height
      // beats the cap' above.)
      expect(result.afterOuterDrag.outerFitUser).toBeUndefined();
      expect(result.afterOuterDrag.saves).toEqual([
        { panelId: 'inner-grip', heightPx: 181 },
        { panelId: 'inner-grip', heightPx: 321 },
      ]);
    });
  });
}

test('screenshots', async ({ page }, testInfo) => {
  test.skip(!process.env.FIT_SHOTS, 'only when capturing evidence');
  for (const size of SIZES) {
    await open(page, testInfo, size);
    await page.screenshot({ path: `${process.env.FIT_SHOTS}/fit-${testInfo.project.name}-${size.width}x${size.height}.png` });
  }
});
