/**
 * panel.js -- collapse and height resize for every oconeco/panel :: panel/panelx on the page.
 * DOM contract (see that fragment's comment): section[data-panel] holds a
 * button[data-panel-toggle][aria-controls] and a div[data-panel-body]. Vertical resize (`resize-y
 * overflow-auto`) is on by default on panel bodies unless opted out with `resize-none` (oconeco-ui#272);
 * this file records the height the viewer settles on.
 *
 * Band click (oconeco-ui#181): a click anywhere on the header band ([data-panel-band]) folds or
 * unfolds, except on a link, button, field, [role=button], [data-no-fold] or inside a hover card, and
 * except a click that ends a text selection. aria-expanded stays on the chevron button.
 *
 * Resize moves the content (oconeco-ui#181): the body is a flex column and a [data-fill] table or
 * list inside takes the height the drag leaves. The drag cannot grow past the content: at
 * pointerdown the body's max-height is set to its natural (content) height. A saved height is not
 * re-trimmed on load: content that arrives later (a lazy cloud panel) would be measured while empty.
 *
 * Optimal height (oconeco-ui#194; on by default since oconeco-ui#272): a section[data-fit-viewport]
 * (unless data-fit-viewport="false") opens at its content's natural
 * height, capped so the panel never exceeds 95% of the window (100dvh minus a pinned header, found as
 * the first `[data-pinned-header]` or the `--oc-header-h` custom property). Taller content scrolls
 * inside the body. The FIRST such panel on the page that holds a data-fill table or tree is the
 * "primary" table and is further capped at 90% of the space between its top edge and the window's
 * bottom (skipped when under 240px of that space is left, i.e. the table starts below the fold); any
 * later table panel gets the 95% cap only. The cap is an inline max-height, never a
 * height, so content shorter than the cap leaves no blank space. A height the viewer dragged (or a
 * saved one, rendered as an inline height) always wins, in either direction: the cap is dropped for
 * that panel and the automatic size is never saved. Refit (debounced) on window resize, on htmx swaps inside the
 * panel and on unfold; a refit never moves a panel's scroll position and writes nothing to a
 * panel whose cap is unchanged.
 *
 * Three tiers (oconeco-ui#339). (1) A panel with no [data-fill] table whose content fits under the cap
 * renders at natural height: no inner scroll, no resize grip (inline overflow-y visible, resize none).
 * (2) The primary [data-fill] table gets a bottom role="separator" handle (24px hit area; drag, ArrowUp /
 * ArrowDown, click toggles fitted <-> last height, double-click or Home resets) instead of the browser grip,
 * so the table's [data-oc-scroll] is the only scroller. (3) Any other panel whose content outgrows the cap
 * keeps the capped scroll and the grip, and Shift+ArrowUp / Shift+ArrowDown on its chevron resizes it (no
 * extra tab stop). A saved height taller than the window is clamped when rendered (an inline max-height)
 * and the stored value is never rewritten. A reset sends {panelId, clearHeight: true} (a zero or null
 * height cannot clear it); [data-panel-reset-layout] (or window.oconecoPanelResetLayout()) does that for
 * every panel that has a height.
 *
 * After every toggle a bubbling `oconeco:panel-toggle` CustomEvent (detail {panelId, open}) fires on
 * the section.
 *
 * Keyboard (issue #162, registered in keymap.js under scope `panel`): Shift+J / Shift+K move focus to
 * the next / previous visible panel's toggle button (scrolled into view; the button's focus ring shows
 * where you are), and `z` folds or unfolds the panel holding focus. Shift+J/K rather than `]p`/`[p`
 * because a `]` prefix would collide with the pager's own `[` / `]` keys.
 *
 * Persistence is opt-in and server-side: with <meta name="oconeco-panel-prefs-url"> on the page,
 * changes are PUT there as {panelId, open} / {panelId, heightPx}. Without it nothing is saved
 * (deliberately no localStorage: the policy keeps view preferences on the server).
 */
(function () {
    'use strict';
    if (window.oconecoPanelLoaded) return; // fand-app re-runs scripts inside a swapped <main>
    window.oconecoPanelLoaded = true;

    function csrfHeaders() {
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        var headers = { 'Content-Type': 'application/json' };
        if (tokenEl && headerEl) headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        return headers;
    }

    function save(update) {
        var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
        if (!meta || !meta.content || !update.panelId) return;
        fetch(meta.content, {
            method: 'PUT', credentials: 'same-origin', headers: csrfHeaders(), body: JSON.stringify(update)
        }).catch(function () { /* a lost save only costs the remembered state */ });
    }

    function toggle(btn) {
        var body = document.getElementById(btn.getAttribute('aria-controls'));
        if (!body) return;
        var open = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        body.hidden = !open;
        var section = btn.closest('[data-panel]');
        save({ panelId: section ? section.id : null, open: open });
        // Lets a panel's content load on first open (oconeco/cloud-panel, OconecoCloud.onFirstOpen).
        (section || btn).dispatchEvent(new CustomEvent('oconeco:panel-toggle', {
            bubbles: true, detail: { panelId: section ? section.id : null, open: open }
        }));
    }

    var HANDLE_PX = 24; // the browser's resize grip is about 15px; a little slack

    function isResizable(body) {
        var r = window.getComputedStyle(body).resize;
        return r === 'vertical' || r === 'both';
    }

    // The height the body would have with nothing forcing it taller: its fill children collapse to
    // their content. Measured by lifting the inline height and max-height for one synchronous layout
    // read, so nothing paints. 0 when the body is not rendered (folded, or not yet laid out).
    function naturalHeight(body) {
        if (body.hidden || body.getClientRects().length === 0) return 0;
        var h = body.style.height, mh = body.style.maxHeight;
        // Lifting the limits resets the scroll of the body and of any table scroller inside it: put them back.
        var at = scrollers(body).map(function (el) { return [el, el.scrollTop]; });
        body.style.height = 'auto';
        body.style.maxHeight = 'none';
        var natural = body.offsetHeight;
        body.style.height = h;
        body.style.maxHeight = mh;
        at.forEach(function (pair) { if (pair[1] > 0) pair[0].scrollTop = pair[1]; });
        return natural;
    }

    // ---- optimal height (oconeco-ui#194) ----------------------------------------------------
    var WINDOW_CAP = 0.95;   // no panel taller than this share of the window
    var TABLE_SHARE = 0.9;   // the primary table's share of the space below its top
    var GAP_PX = 8;          // breathing room under the primary table
    var MIN_TABLE_PX = 240;  // below this much room the 90% rule is skipped (table is below the fold)

    function pinnedHeaderPx() {
        var el = document.querySelector('[data-pinned-header]');
        if (el) return el.getBoundingClientRect().bottom > 0 ? el.getBoundingClientRect().height : 0;
        var v = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--oc-header-h'));
        return isNaN(v) ? 0 : v;
    }

    function isFitSection(section) {
        return !!section && section.hasAttribute('data-fit-viewport') && section.getAttribute('data-fit-viewport') !== 'false';
    }

    function fitPanels() {
        var primaryTaken = false;
        document.querySelectorAll('section[data-fit-viewport]').forEach(function (section) {
            if (!isFitSection(section)) return;
            var body = Array.prototype.filter.call(section.querySelectorAll('[data-panel-body]'), function (el) {
                return el.closest('[data-panel]') === section;
            })[0];
            if (!body) return;
            var isTable = Array.prototype.some.call(body.querySelectorAll('[data-fill]'), function (el) {
                return el.closest('[data-panel]') === section;
            });
            var primary = isTable && !primaryTaken && body.getClientRects().length > 0;
            if (primary) primaryTaken = true;
            if (primary) ensureHandle(section, body);
            syncHandle(section, body);
            fitOne(section, body, primary, isTable);
        });
    }

    // Band, borders and the handle (independent of the body's own cap).
    function chromePx(section, body) { return section.offsetHeight - body.offsetHeight; }

    function windowCapPx(section, body) {
        return WINDOW_CAP * (window.innerHeight - pinnedHeaderPx()) - chromePx(section, body);
    }

    // A saved height is rendered as an inline height; when it is taller than this window (a 900px desktop
    // value on a 1280x800 laptop) an inline max-height trims what is drawn. The stored value is untouched:
    // nothing here saves, and a bigger window lifts the trim again (oconeco-ui#339).
    function clampSaved(body, cap) {
        var h = parseFloat(body.style.height);
        var limit = Math.max(Math.floor(cap), 80);
        if (body.dataset.fitSaved && h > limit) {
            if (body.style.maxHeight !== limit + 'px') body.style.maxHeight = limit + 'px';
            body.dataset.fitClamped = '1';
        } else if (body.dataset.fitClamped) {
            body.style.maxHeight = '';
            delete body.dataset.fitClamped;
        }
    }

    function fitOne(section, body, primary, isTable) {
        if (!body.dataset.fitBound) {
            body.dataset.fitBound = '1';
            if (body.style.height) { body.dataset.fitUser = '1'; body.dataset.fitSaved = '1'; }
        }
        if (body.hidden || body.getClientRects().length === 0) return;
        var vh = window.innerHeight;
        var header = pinnedHeaderPx();
        var chrome = chromePx(section, body); // band, borders, handle (independent of the cap)
        var cap = WINDOW_CAP * (vh - header) - chrome;
        // The viewer's own height wins: a drag marked it, a saved height arrived as an inline height.
        // A saved one is only trimmed to the window, never replaced.
        if (body.dataset.fitUser) { clampSaved(body, cap); syncHandle(section, body); return; }
        if (primary) {
            // The top is measured in unscrolled document coordinates — adding back both window scroll
            // and any scrolled ancestor containers (such as an outer fitted panel's body) — so
            // scrolling never changes the answer. A table that starts too near or past the window's
            // bottom has no "space below" to fill: it keeps the 95% cap only, rather than being squashed.
            var docTop = section.getBoundingClientRect().top + window.pageYOffset;
            for (var p = section.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
                docTop += p.scrollTop;
            }
            var share = TABLE_SHARE * (vh - Math.max(docTop, header)) - chrome - GAP_PX;
            if (share >= MIN_TABLE_PX) cap = Math.min(cap, share);
        }
        var limit = Math.max(Math.floor(cap), 80);
        var maxHeight = limit + 'px';
        // Tier 1: no table and the content fits under the cap: natural height, nothing to scroll and no
        // grip to trap the pointer (oconeco-ui#339). Content that grows later re-measures on the next fit.
        var natural = !isTable ? naturalHeight(body) : 0;
        var isNatural = !isTable && natural > 0 && natural <= limit;
        // Always scroll the capped body: a table that is not a direct child of the body (wrapped in an
        // htmx target div) does not fill it, and a bodyClass without overflow-auto would clip it.
        var overflowY = isNatural ? 'visible' : 'auto';
        if (isNatural) maxHeight = '';
        // A handle replaces the browser's grip; a natural body has no grip either.
        var resizeOff = isNatural || hasHandle(section);
        // Unchanged cap: write nothing, so a refit triggered by something elsewhere on the page
        // cannot disturb this panel (oconeco-ui#194).
        if (body.style.maxHeight === maxHeight && body.style.overflowY === overflowY && resizeOff === (body.dataset.fitResizeOrig !== undefined)) { syncHandle(section, body); return; }
        // Changing max-height can reset or clamp the scroll position of the body and of the
        // scrolling table inside it: put each back, clamped by the browser to the new range.
        var saved = scrollers(body).map(function (el) { return [el, el.scrollTop]; });
        body.style.maxHeight = maxHeight;
        body.style.overflowY = overflowY;
        setResizeOff(body, resizeOff);
        saved.forEach(function (pair) { if (pair[1] > 0) pair[0].scrollTop = pair[1]; });
        syncHandle(section, body);
    }

    // ---- the height handle, reset and Shift+Arrow resize (oconeco-ui#339) ---------------------
    var HANDLE_MIN_PX = 48, HANDLE_HIT_PX = 24, KEY_STEP_PX = 24, KEY_STEP_BIG_PX = 120, SHIFT_STEP_PX = 48, CLICK_GAP_MS = 250, SAVE_DEBOUNCE_MS = 400;
    var saveTimers = new WeakMap();

    function panelId(section) { return section ? section.id : null; }

    function bodyOf(section) {
        return Array.prototype.filter.call(section.querySelectorAll('[data-panel-body]'), function (el) {
            return el.closest('[data-panel]') === section;
        })[0];
    }

    // Turns the browser's resize grip off (and back on) without losing a resize value the caller put inline.
    function setResizeOff(body, off) {
        if (off) {
            if (body.dataset.fitResizeOrig === undefined) body.dataset.fitResizeOrig = body.style.resize;
            body.style.resize = 'none';
        } else if (body.dataset.fitResizeOrig !== undefined) {
            body.style.resize = body.dataset.fitResizeOrig;
            delete body.dataset.fitResizeOrig;
        }
    }

    function handleOf(section) { return section.querySelector(':scope > [data-panel-handle]'); }
    function hasHandle(section) { return !!handleOf(section); }

    function ensureHandle(section, body) {
        if (handleOf(section)) return;
        if (!document.getElementById('oconeco-panel-handle-style')) {
            var st = document.createElement('style');
            st.id = 'oconeco-panel-handle-style';
            st.textContent = '[data-panel-handle]{box-sizing:border-box;position:relative;height:' + HANDLE_HIT_PX + 'px;cursor:ns-resize;touch-action:none;border-top:1px solid var(--color-line-strong,#888)}' +
                '[data-panel-handle]::after{content:"";position:absolute;left:50%;top:50%;width:48px;height:3px;margin:-1px 0 0 -24px;border-radius:2px;background:currentColor;opacity:.35}' +
                '[data-panel-handle]:hover::after,[data-panel-handle]:focus-visible::after{opacity:.8}' +
                '[data-panel-handle]:focus-visible{outline:2px solid var(--color-accent,Highlight);outline-offset:-2px}' +
                '[data-panel-handle][hidden]{display:none}';
            document.head.appendChild(st);
        }
        var title = section.querySelector('[id$="-title"]');
        var h = document.createElement('div');
        h.setAttribute('data-panel-handle', '');
        h.setAttribute('role', 'separator');
        h.setAttribute('aria-orientation', 'horizontal');
        h.setAttribute('aria-label', 'Resize ' + (title ? title.textContent.trim() : 'panel'));
        h.setAttribute('aria-controls', body.id);
        h.tabIndex = 0;
        h.hidden = body.hidden;
        section.appendChild(h);
        setResizeOff(body, true);
        bindHandle(section, body, h);
    }

    function syncHandle(section, body) {
        var h = handleOf(section);
        if (!h) return;
        h.hidden = body.hidden;
        if (body.hidden) return;
        h.setAttribute('aria-valuemin', String(Math.round(HANDLE_MIN_PX)));
        h.setAttribute('aria-valuemax', String(Math.max(HANDLE_MIN_PX, Math.floor(windowCapPx(section, body)))));
        h.setAttribute('aria-valuenow', String(Math.round(body.offsetHeight)));
    }

    // The tallest a drag or key may make the body: the window cap, and never past the content.
    function maxHeightFor(section, body) {
        var cap = windowCapPx(section, body);
        var natural = naturalHeight(body);
        return natural > 0 ? Math.min(cap, natural) : cap;
    }

    function scheduleSave(section, body) {
        window.clearTimeout(saveTimers.get(body));
        saveTimers.set(body, window.setTimeout(function () {
            save({ panelId: panelId(section), heightPx: Math.round(body.offsetHeight) });
        }, SAVE_DEBOUNCE_MS));
    }

    // Puts the viewer's own height on the body. The fit's cap and any trim of a saved height are dropped.
    function setUserHeight(section, body, px, persist, knownMax) {
        // A drag measures the content once at its start and passes it in: a big table is slow to re-measure per move.
        var max = Math.max(HANDLE_MIN_PX, Math.floor(knownMax !== undefined ? knownMax : maxHeightFor(section, body)));
        px = Math.round(Math.min(max, Math.max(HANDLE_MIN_PX, px)));
        body.style.height = px + 'px';
        body.style.maxHeight = '';
        // A content-box body (no Tailwind preflight) draws taller than its height by its border and padding.
        var extra = body.offsetHeight - px;
        if (extra > 0) body.style.height = (px - extra) + 'px';
        if (body.style.overflowY === 'visible') body.style.overflowY = 'auto';
        body.dataset.fitUser = '1';
        delete body.dataset.fitSaved;
        delete body.dataset.fitClamped;
        syncHandle(section, body);
        if (persist === 'now') {
            window.clearTimeout(saveTimers.get(body));
            save({ panelId: panelId(section), heightPx: px });
        } else if (persist) {
            scheduleSave(section, body);
        }
    }

    // Back to the automatic fit. Remembers the height it leaves so a click on the handle can return to it.
    function resetHeight(section, body, persist) {
        window.clearTimeout(saveTimers.get(body));
        if (body.style.height) body.dataset.lastHeight = String(Math.round(body.offsetHeight));
        body.style.height = '';
        body.style.maxHeight = '';
        delete body.dataset.fitUser;
        delete body.dataset.fitSaved;
        delete body.dataset.fitClamped;
        if (persist && panelId(section)) save({ panelId: panelId(section), clearHeight: true });
        queueFit();
        window.requestAnimationFrame(function () { syncHandle(section, body); });
    }

    // Click: fitted <-> the last height the viewer had.
    function toggleFitted(section, body) {
        if (body.dataset.fitUser) {
            resetHeight(section, body, true);
        } else if (body.dataset.lastHeight) {
            setUserHeight(section, body, parseFloat(body.dataset.lastHeight), 'now');
        }
    }

    function bindHandle(section, body, h) {
        var clickTimer = null;
        h.addEventListener('keydown', function (event) {
            if (event.ctrlKey || event.altKey || event.metaKey) return;
            var step = event.shiftKey ? KEY_STEP_BIG_PX : KEY_STEP_PX;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setUserHeight(section, body, body.offsetHeight + (event.key === 'ArrowDown' ? step : -step), true);
            } else if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                toggleFitted(section, body);
            } else if (event.key === 'Home') {
                event.preventDefault();
                resetHeight(section, body, true);
            }
        });
        h.addEventListener('pointerdown', function (event) {
            if (event.button > 0) return;
            event.preventDefault();
            h.focus({ preventScroll: true });
            var startY = event.clientY, startH = body.offsetHeight, moved = false, dragMax = maxHeightFor(section, body);
            if (h.setPointerCapture && event.pointerId !== undefined) {
                try { h.setPointerCapture(event.pointerId); } catch (e) { /* synthetic pointer */ }
            }
            function onMove(e) {
                var dy = e.clientY - startY;
                if (!moved && Math.abs(dy) < 4) return;
                moved = true;
                setUserHeight(section, body, startH + dy, false, dragMax);
            }
            function end() {
                h.removeEventListener('pointermove', onMove);
                h.removeEventListener('pointerup', onUp);
                h.removeEventListener('pointercancel', onCancel);
            }
            function onUp() {
                end();
                if (moved) { save({ panelId: panelId(section), heightPx: Math.round(body.offsetHeight) }); return; }
                // A second click inside the gap is a double-click: reset. A lone click waits out the gap, then toggles.
                if (clickTimer) {
                    window.clearTimeout(clickTimer);
                    clickTimer = null;
                    resetHeight(section, body, true);
                } else {
                    clickTimer = window.setTimeout(function () { clickTimer = null; toggleFitted(section, body); }, CLICK_GAP_MS);
                }
            }
            function onCancel() {
                end();
                if (moved) { if (startH) setUserHeight(section, body, startH, false); }
            }
            h.addEventListener('pointermove', onMove);
            h.addEventListener('pointerup', onUp);
            h.addEventListener('pointercancel', onCancel);
        });
    }

    // Shift+ArrowUp / Shift+ArrowDown on a panel's chevron resizes a panel that scrolls (tier 3 and the
    // primary table): no extra tab stop. A natural-height panel has nothing to resize.
    document.addEventListener('keydown', function (event) {
        if (!event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        var btn = event.target && event.target.closest ? event.target.closest('[data-panel-toggle]') : null;
        if (!btn) return;
        var section = btn.closest('[data-panel]');
        var body = document.getElementById(btn.getAttribute('aria-controls'));
        if (!section || !body || body.hidden || body.getClientRects().length === 0) return;
        if (body.style.overflowY === 'visible' || (window.getComputedStyle(body).resize === 'none' && !hasHandle(section))) return;
        event.preventDefault();
        setUserHeight(section, body, body.offsetHeight + (event.key === 'ArrowDown' ? SHIFT_STEP_PX : -SHIFT_STEP_PX), true);
    });

    // Reset layout (oconeco-ui#339): every panel with a saved or dragged height goes back to the automatic
    // fit, and the server is told with clearHeight (never a zero or null height).
    function resetLayout() {
        document.querySelectorAll('section[data-panel]').forEach(function (section) {
            var body = bodyOf(section);
            if (!body || !(body.style.height || body.dataset.fitUser)) return;
            resetHeight(section, body, true);
        });
    }
    window.oconecoPanelResetLayout = resetLayout;
    document.addEventListener('click', function (event) {
        var t = event.target;
        if (t && t.closest && t.closest('[data-panel-reset-layout]')) resetLayout();
    });

    // The body and the scrolling area of any table inside it (table.html marks that element
    // data-oc-scroll; the [data-fill] wrapper around it does not scroll itself).
    function scrollers(body) {
        return [body].concat(Array.prototype.slice.call(body.querySelectorAll('[data-oc-scroll]')));
    }

    var fitQueued = false;
    function queueFit() {
        if (fitQueued) return;
        fitQueued = true;
        window.requestAnimationFrame(function () { fitQueued = false; fitPanels(); });
    }
    // A window drag fires resize many times a second: fit once it settles (the fit itself skips
    // panels whose cap did not change, and keeps every panel's scroll position).
    var resizeTimer = null;
    window.addEventListener('resize', function () {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(queueFit, 100);
    });
    document.addEventListener('oconeco:panel-toggle', queueFit);
    // Other things that change the room a panel has (oconeco-ui#335): a tab becoming visible (its
    // panels were measured at 0 while hidden), a frame/focus-mode change (a [data-focus-collapse]
    // panel above folds or unfolds) and the site header pinning or unpinning.
    ['oconeco:tab-show', 'oconeco:frame-change', 'oconeco:header-pin', 'oconeco:layout-change'].forEach(function (name) {
        document.addEventListener(name, queueFit);
    });

    function bindBody(body) {
        if (body.dataset.panelBound) return;
        body.dataset.panelBound = '1';
        // A resize drag starts with pointerdown on the body's handle and may end anywhere, so the
        // pointerup is caught on the document, once per drag.
        body.addEventListener('pointerdown', function (event) {
            if (!isResizable(body)) return;
            // Only the handle (the bottom-right corner) resizes; a click on a row is not a drag, and
            // measuring the content on every click would force a layout of the whole table.
            var r = body.getBoundingClientRect();
            if (event.clientX < r.right - HANDLE_PX || event.clientY < r.bottom - HANDLE_PX) return;
            // pointerdown bubbles: ignore a grip press that started in a nested panel's body (oconeco-ui#324).
            if (!event.target || !event.target.closest || event.target.closest('[data-panel-body]') !== body) return;
            var before = body.offsetHeight;
            var natural = naturalHeight(body);
            var priorMax = body.style.maxHeight;
            // The browser's own handle honours max-height, so growth stops where the content does.
            if (natural > 0) body.style.maxHeight = natural + 'px';
            // A fitted body has no inline height (it is auto, held by the cap). Raising the cap alone
            // would grow it to the content at once, so pin the current height for the duration of the
            // drag and give it back if nothing moved (oconeco-ui#194).
            var section = body.closest('[data-panel]');
            var fitSection = isFitSection(section);
            var priorHeight = body.style.height;
            var pinned = priorHeight === '' && fitSection;
            if (pinned) body.style.height = before + 'px';
            function release() {
                document.removeEventListener('pointerup', onUp);
                document.removeEventListener('pointercancel', onCancel);
            }
            function onUp() {
                release();
                // A dragged height beats the automatic fit (oconeco-ui#194): measure it while the drag's
                // own max-height is still on, and if the person moved it, drop the fit's cap for good.
                if (fitSection && Math.abs(body.offsetHeight - before) > 2) {
                    body.dataset.fitUser = '1';
                    delete body.dataset.fitSaved;
                    delete body.dataset.fitClamped;
                    priorMax = '';
                }
                if (pinned && Math.abs(body.offsetHeight - before) <= 2) body.style.height = priorHeight;
                body.style.maxHeight = priorMax;
                var after = body.offsetHeight;
                if (natural > 0 && after > natural) {
                    body.style.height = natural + 'px';
                    after = natural;
                }
                var changed = Math.abs(after - before) > 2;
                if (changed) {
                    save({ panelId: section ? section.id : null, heightPx: Math.round(after) });
                }
            }
            // pointercancel (touch cancel, Alt+Tab, window blur) is not a pointerup: give back the
            // drag's transient max-height and pinned height and save nothing (oconeco-ui#335).
            function onCancel() {
                release();
                body.style.maxHeight = priorMax;
                // The browser's own resize already wrote the dragged height; give back the start value
                // whether or not the fit had pinned it (empty or an explicit one).
                body.style.height = priorHeight;
            }
            document.addEventListener('pointerup', onUp);
            document.addEventListener('pointercancel', onCancel);
        });
    }

    function bindAll(root) {
        queueFit();
        (root.querySelectorAll ? root : document).querySelectorAll('[data-panel-body]').forEach(bindBody);
        if (root.matches && root.matches('[data-panel-body]')) bindBody(root);
    }

    // Anything a click on the band must leave alone: controls, links, a popped hover card.
    var INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role=button], [contenteditable], [data-no-fold], [popover]';

    function endsTextSelection() {
        var sel = window.getSelection ? window.getSelection() : null;
        return !!sel && !sel.isCollapsed && String(sel).length > 0;
    }

    // One delegated click listener covers panels swapped in later, with no per-button binding.
    // The chevron button folds as before; a click elsewhere on the band folds too (oconeco-ui#181).
    document.addEventListener('click', function (event) {
        var target = event.target;
        if (!target || !target.closest) return;
        var btn = target.closest('[data-panel-toggle]');
        if (btn) { toggle(btn); return; }
        var band = target.closest('[data-panel-band]');
        if (!band) return;
        var inner = target.closest(INTERACTIVE);
        if (inner && band.contains(inner)) return;
        if (target.closest('[popover]')) return;
        if (endsTextSelection()) return;
        var own = band.querySelector('[data-panel-toggle]');
        if (own) toggle(own);
    });

    // About this card (oconeco-ui#423): the popover opens natively from the button's popovertarget (click,
    // Enter, Space; Esc and an outside click close it). All that is left is placing it under the button.
    document.addEventListener('toggle', function (event) {
        var card = event.target;
        if (!card || !card.matches || !card.matches('[data-panel-about]') || event.newState !== 'open') return;
        var btn = document.querySelector('[popovertarget="' + card.id + '"]');
        if (!btn) return;
        var r = btn.getBoundingClientRect();
        var w = card.offsetWidth;
        var left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
        card.style.inset = 'auto';
        card.style.margin = '0';
        card.style.left = left + 'px';
        var top = r.bottom + 4;
        // A button near the bottom edge: open above it instead of running off the window.
        if (top + card.offsetHeight > window.innerHeight - 8) top = Math.max(8, r.top - card.offsetHeight - 4);
        card.style.top = top + 'px';
    }, true);

    // ---- keyboard (issue #162) --------------------------------------------------------------
    // Panels in document order that are actually rendered (a panel inside a folded panel is not).
    function visiblePanels() {
        return Array.prototype.filter.call(document.querySelectorAll('[data-panel]'), function (p) {
            return p.getClientRects().length > 0 && p.querySelector('[data-panel-toggle]');
        });
    }

    // The innermost panel holding focus, else the one last reached by these keys.
    var lastPanel = null;
    function currentPanel() {
        var active = document.activeElement;
        var held = active && active.closest ? active.closest('[data-panel]') : null;
        if (held) return held;
        if (lastPanel && !document.contains(lastPanel)) lastPanel = null;
        return lastPanel;
    }

    document.addEventListener('htmx:beforeCleanupElement', function (event) {
        var el = (event.detail && event.detail.elt) || event.target;
        if (lastPanel && el && el.contains && el.contains(lastPanel)) {
            lastPanel = null;
        }
    });

    function focusPanel(section) {
        var btn = section.querySelector('[data-panel-toggle]');
        lastPanel = section;
        btn.focus({ preventScroll: true });
        // The toggle is a small target; bring the whole panel (or its top, if taller than the
        // viewport) into view so the user sees where they landed.
        if (section.scrollIntoView) section.scrollIntoView({ block: 'nearest' });
    }

    function stepPanel(delta) {
        var panels = visiblePanels();
        if (panels.length === 0) return;
        var at = panels.indexOf(currentPanel());
        var next = at < 0 ? (delta > 0 ? 0 : panels.length - 1) : Math.min(panels.length - 1, Math.max(0, at + delta));
        focusPanel(panels[next]);
    }

    function foldCurrent() {
        var section = currentPanel();
        var btn = section && section.querySelector('[data-panel-toggle]');
        if (!btn) return false;
        var body = document.getElementById(btn.getAttribute('aria-controls'));
        var hadFocusInside = body && body.contains(document.activeElement);
        toggle(btn);
        // Folding hides the body: take focus with it to the toggle so the user is not left on nothing.
        if (hadFocusInside && body.hidden) btn.focus({ preventScroll: true });
        return true;
    }

    if (window.keymap) {
        window.keymap.register({
            id: 'panel.next', scope: 'panel', keys: ['Shift+J'], label: 'Jump to the next panel',
            handler: function (event) { event.preventDefault(); stepPanel(1); }
        });
        window.keymap.register({
            id: 'panel.prev', scope: 'panel', keys: ['Shift+K'], label: 'Jump to the previous panel',
            handler: function (event) { event.preventDefault(); stepPanel(-1); }
        });
        window.keymap.register({
            id: 'panel.fold', scope: 'panel', keys: ['z'], label: 'Fold or unfold the current panel',
            handler: function (event) { if (foldCurrent()) event.preventDefault(); }
        });
    }

    document.addEventListener('htmx:historyRestore', function () {
        document.querySelectorAll('[data-panel-body][data-panel-bound]').forEach(function (el) {
            delete el.dataset.panelBound;
        });
        bindAll(document);
    });

    if (window.htmx) {
        window.htmx.onLoad(function (el) { bindAll(el); });
    } else {
        document.addEventListener('DOMContentLoaded', function () { bindAll(document); });
    }
})();
