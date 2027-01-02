/**
 * split.js -- the column splitter for oconeco/split :: handle (see that fragment's comment for the
 * markup). A row [data-oc-split="<id>"] holds a start column [data-oc-split-start], the handle
 * [data-oc-split-handle] and the rest. The start column's width is the row's CSS variable
 * --oc-split-start (a percentage); this file only changes that variable, the handle's
 * aria-valuenow, and saves the result.
 *
 * Inputs here act only while the row's handle is displayed (a page may hide or wrap it at its own
 * breakpoint, e.g. a 2xl-only handle); otherwise they are ignored and a saved collapse is not applied
 * (data-oc-split-stacked, see refreshRow). That flag is recomputed on load, after a swap, on window resize, when
 * focus mode turns on or off and when a master-detail placement changes.
 *
 * Collapse (oconeco-ui#338): the rail (everything in the row that is not the start column or the
 * handle) hides when the row has data-oc-split-open="false" (frame.css, lg and up only). Open state
 * is independent of the left menu and of Focus Mode: focus mode hides the rail by its own CSS and
 * never touches this attribute or the saved `open`, so leaving focus restores what was there.
 * Ways to toggle: a [data-oc-split-toggle="<id>"] button (oconeco/split :: toggle), Enter on the
 * focused separator (WAI-ARIA window splitter), a click on the handle's chevron or, while
 * collapsed, anywhere on the handle, and Alt+Backslash (keymap id split.rail, typingGuard).
 * Saved as {panelId: <split id>, open} to the same prefs URL as the width.
 *
 * Every row sharing one data-oc-split id stays in step on BOTH width and open state, so an app
 * with several rows of one table-like layout (CorpusMinder's forum-cols) needs no observer glue.
 * Each change fires a bubbling `oconeco:layout-change` ({splitId, open, widthPct}) on document so
 * panel.js and table-expand.js refit.
 *
 * Keys: ArrowLeft/ArrowRight move 2%, Home/End go to the min/max, Enter collapses/restores. These listen on the handle
 * element itself, never the document: keymap.js's own header exempts a widget that owns arrow
 * keys scoped to itself, and a focused role="separator" is that (WAI-ARIA window splitter pattern).
 * The arrow/Home/End/Enter keys above are not page shortcuts, so they are not registered with keymap.js. The one
 * page shortcut, Alt+Backslash (collapse the rail), is: id split.rail, registered below once keymap.js has loaded.
 *
 * Nothing is bound per element up front (see the delegation note at the bottom), so no htmx hook
 * is needed.
 *
 * Saving: with <meta name="oconeco-panel-prefs-url"> on the page, a change is PUT there as
 * {panelId: <split id>, widthPct} (debounced for keys, once per drag). Without it nothing is saved.
 * No localStorage (policy: view preferences live on the server).
 */
(function () {
    'use strict';
    if (window.oconecoSplitLoaded) return; // fand-app re-runs scripts inside a swapped <main>
    window.oconecoSplitLoaded = true;

    var STEP = 2;

    function csrfHeaders() {
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        var headers = { 'Content-Type': 'application/json' };
        if (tokenEl && headerEl) headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        return headers;
    }

    function save(splitId, field) {
        if (typeof field === 'number') field = { widthPct: field };
        var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
        if (!meta || !meta.content || !splitId) return;
        fetch(meta.content, {
            method: 'PUT', credentials: 'same-origin', headers: csrfHeaders(),
            body: JSON.stringify(Object.assign({ panelId: splitId }, field))
        }).catch(function () { /* a lost save only costs the remembered width */ });
    }

    function num(v, fallback) {
        var n = parseFloat(v);
        return isNaN(n) ? fallback : n;
    }

    function bounds(row) {
        return { min: num(row.dataset.ocSplitMin, 30), max: num(row.dataset.ocSplitMax, 80) };
    }

    function current(row, handle) {
        return num(handle.getAttribute('aria-valuenow'), num(row.dataset.ocSplitDefault, 70));
    }

    function rowsOf(splitId) {
        var all = document.querySelectorAll('[data-oc-split]');
        var out = [];
        for (var i = 0; i < all.length; i++) if (all[i].dataset.ocSplit === splitId) out.push(all[i]);
        return out;
    }

    /** The row's own handle at any depth (a page may wrap it, e.g. in a breakpoint div); a nested split's handle is not ours. */
    function handleIn(row) {
        var all = row.querySelectorAll('[data-oc-split-handle]');
        for (var i = 0; i < all.length; i++) {
            if (all[i].closest('[data-oc-split]') === row) return all[i];
        }
        return null;
    }

    /** True when the row's handle is actually on screen: a page that hides it (stacked layout) cannot collapse. */
    function handleShown(row) {
        var h = handleIn(row);
        return !!h && h.getClientRects().length > 0;
    }

    /**
     * A row that loaded inside a hidden container (inactive tab, closed <details>) is measured while its
     * handle has no box, so it is marked stacked and a saved collapse is ignored. Nothing else fires when the
     * container is shown, so watch the row and measure again on the hidden -> shown transition only. Acting
     * on that one transition (not on every size change) keeps the callback from feeding itself: refreshRow
     * toggles attributes that can change the row's size, and the next notification then sees no transition.
     */
    var rowWasVisible = window.WeakMap ? new WeakMap() : null;
    var rowObserver = window.ResizeObserver && rowWasVisible ? new ResizeObserver(function (entries) {
        entries.forEach(function (entry) {
            var row = entry.target;
            if (!row.isConnected) { unwatchRow(row); return; }
            var now = row.getClientRects().length > 0;
            var was = rowWasVisible.get(row);
            rowWasVisible.set(row, now);
            if (now && !was) refreshRow(row);
        });
    }) : null;
    function watchVisibility(row) {
        if (!rowObserver || rowWasVisible.has(row)) return;
        rowWasVisible.set(row, row.getClientRects().length > 0);
        rowObserver.observe(row);
    }
    function unwatchRow(row) {
        if (!rowObserver) return;
        rowObserver.unobserve(row);
        rowWasVisible.delete(row);
    }
    // htmx removes a row (swap, history restore) through this event: stop watching it.
    document.addEventListener('htmx:beforeCleanupElement', function (event) {
        var el = event.target;
        if (!el || !el.querySelectorAll) return;
        if (el.matches && el.matches('[data-oc-split]')) unwatchRow(el);
        el.querySelectorAll('[data-oc-split]').forEach(unwatchRow);
    });

    /**
     * Keeps frame.css honest about two things it cannot see: which direct child of the row holds the
     * handle (data-oc-split-keep: never hidden when collapsed), and whether the handle is displayed at
     * all (data-oc-split-stacked: the page's own breakpoint has stacked the columns, so a saved
     * collapse must not hide the rail). Run on load, after a swap and on every resize.
     */
    function refreshRow(row) {
        var h = handleIn(row);
        if (!h) return;
        watchVisibility(row);
        var top = h;
        while (top.parentElement && top.parentElement !== row) top = top.parentElement;
        if (top !== h && top.parentElement === row) top.setAttribute('data-oc-split-keep', '');
        // A handle swapped in on its own comes with the server's aria-expanded; the row's state wins.
        if (row.hasAttribute('data-oc-split-open')) h.setAttribute('aria-expanded', isOpen(row) ? 'true' : 'false');
        // frame.css hides the handle (and its wrapper) in focus mode on an ordinary split row; keep the
        // last answer there and recompute on leaving. A master-detail row ([data-oc-md]) decides for
        // itself whether its handle shows in focus mode (master-detail.css: next-to and xl and up), so
        // it is measured in focus mode too; otherwise a collapse saved in the normal view, where the
        // handle is hidden and the row is marked stacked, would never hide the details.
        if (document.documentElement.classList.contains('oc-frame-focus') && !row.hasAttribute('data-oc-md')) return;
        var shown = h.getClientRects().length > 0;
        if (shown) row.removeAttribute('data-oc-split-stacked');
        else row.setAttribute('data-oc-split-stacked', '');
    }

    function refreshAll(root) {
        var scope = root && root.querySelectorAll ? root : document;
        var rows = Array.prototype.slice.call(scope.querySelectorAll('[data-oc-split]'));
        if (scope.matches && scope.matches('[data-oc-split]')) rows.unshift(scope);
        rows.forEach(refreshRow);
    }

    window.addEventListener('load', function () { refreshAll(document); });
    var refreshQueued = false;
    window.addEventListener('resize', function () {
        if (refreshQueued) return;
        refreshQueued = true;
        requestAnimationFrame(function () { refreshQueued = false; refreshAll(document); });
    });

    function layoutChanged(row) {
        document.dispatchEvent(new CustomEvent('oconeco:layout-change', { detail: {
            splitId: row.dataset.ocSplit, open: isOpen(row), widthPct: num(handleIn(row) && handleIn(row).getAttribute('aria-valuenow'), null)
        } }));
    }

    /** Sets the start column to [pct] (clamped, whole percent) on every row of this split id; returns what it set. */
    function apply(row, handle, pct) {
        var b = bounds(row);
        var clamped = Math.round(Math.min(b.max, Math.max(b.min, pct)));
        var rows = rowsOf(row.dataset.ocSplit);
        if (rows.indexOf(row) < 0) rows.push(row);
        rows.forEach(function (r) {
            r.style.setProperty('--oc-split-start', clamped + '%');
            var h = handleIn(r) || (r === row ? handle : null);
            if (!h) return;
            h.setAttribute('aria-valuenow', String(clamped));
            h.setAttribute('aria-valuemin', String(b.min));
            h.setAttribute('aria-valuemax', String(b.max));
        });
        layoutChanged(row);
        return clamped;
    }

    function isOpen(row) { return row.getAttribute('data-oc-split-open') !== 'false'; }

    /** Opens or collapses the rail on every row of [row]'s split id, saves it, and returns the new state. */
    function setOpen(row, open) {
        var id = row.dataset.ocSplit;
        rowsOf(id).forEach(function (r) {
            r.setAttribute('data-oc-split-open', open ? 'true' : 'false');
            var h = handleIn(r);
            if (h) h.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        document.querySelectorAll('[data-oc-split-toggle]').forEach(function (b) {
            if (b.getAttribute('data-oc-split-toggle') === id) {
                b.setAttribute('aria-expanded', open ? 'true' : 'false');
            }
        });
        save(id, { open: open });
        layoutChanged(row);
        return open;
    }

    function rowOf(handle) { return handle.closest('[data-oc-split]'); }

    var keyTimers = {};
    function saveSoon(splitId, pct) {
        clearTimeout(keyTimers[splitId]);
        keyTimers[splitId] = setTimeout(function () { save(splitId, pct); }, 400);
    }

    function onKeydown(event) {
        var handle = event.currentTarget;
        if (!handle) return;
        var row = rowOf(handle);
        if (!row || !handleShown(row)) return;
        var b = bounds(row);
        var now = current(row, handle);
        var next;
        switch (event.key) {
            case 'ArrowLeft': next = now - STEP; break;
            case 'ArrowRight': next = now + STEP; break;
            case 'Home': next = b.min; break;
            case 'End': next = b.max; break;
            case 'Enter':
                event.preventDefault();
                setOpen(row, !isOpen(row));
                return;
            default: return;
        }
        event.preventDefault();
        if (!isOpen(row)) return; // a collapsed rail has no width to move
        var set = apply(row, handle, next);
        if (set !== now) saveSoon(row.dataset.ocSplit, set);
    }

    function onPointerdown(event) {
        var handle = event.currentTarget;
        var row = rowOf(handle);
        if (!row || !handleShown(row) || event.button !== 0) return;
        if (!isOpen(row) || (event.target && event.target.closest && event.target.closest('[data-oc-split-chevron]'))) return; // a click, handled below
        event.preventDefault();
        var before = current(row, handle);
        var rect = row.getBoundingClientRect();
        handle.classList.add('is-dragging');
        if (handle.setPointerCapture && event.pointerId !== undefined) {
            try { handle.setPointerCapture(event.pointerId); } catch (e) { /* synthetic events have no live pointer */ }
        }
        function move(e) {
            if (rect.width > 0) apply(row, handle, ((e.clientX - rect.left) / rect.width) * 100);
        }
        function end() {
            handle.removeEventListener('pointermove', move);
            handle.removeEventListener('pointerup', end);
            handle.removeEventListener('pointercancel', end);
            handle.classList.remove('is-dragging');
            var after = current(row, handle);
            if (after !== before) save(row.dataset.ocSplit, after);
        }
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
    }

    var reopenedByClick = 0; // Date.now() of the last click on a collapsed handle that reopened the rail
    var REOPEN_DBLCLICK_MS = 1000; // longer than any OS double-click interval in common use

    function onDblclick(event) {
        var handle = event.currentTarget;
        var row = rowOf(handle);
        if (!row || !handleShown(row) || !isOpen(row)) return;
        if (event.target && event.target.closest && event.target.closest('[data-oc-split-chevron]')) return;
        // The first click of a double-click that began on a collapsed handle already reopened the rail;
        // the dblclick that follows must not also reset the width.
        if (reopenedByClick && Date.now() - reopenedByClick < REOPEN_DBLCLICK_MS) { reopenedByClick = 0; return; }
        var before = current(row, handle);
        var set = apply(row, handle, num(row.dataset.ocSplitDefault, 70));
        if (set !== before) save(row.dataset.ocSplit, set);
    }

    // Pointer and double-click are delegated from the document, so a handle inserted any way
    // (htmx swap, htmx.process, innerHTML, history restore) works with no per-element binding.
    // Keys are the exception: the handle gets its own keydown listener the first time it takes
    // focus (focusin is delegated), which keeps keydown off the document.
    function handleFrom(event) {
        return event.target && event.target.closest ? event.target.closest('[data-oc-split-handle]') : null;
    }

    function delegate(fn) {
        return function (event) {
            var handle = handleFrom(event);
            if (!handle) return;
            fn({ currentTarget: handle, button: event.button, pointerId: event.pointerId, clientX: event.clientX,
                 key: event.key, target: event.target, preventDefault: function () { event.preventDefault(); } });
        };
    }

    // Chevron click collapses/restores; while collapsed, a click anywhere on the handle restores.
    document.addEventListener('click', function (event) {
        var handle = handleFrom(event);
        if (handle) {
            var row = rowOf(handle);
            if (!row || !handleShown(row)) return;
            var onChevron = event.target.closest('[data-oc-split-chevron]');
            var wasOpen = isOpen(row);
            if (onChevron || !wasOpen) setOpen(row, !wasOpen);
            if (!wasOpen && !onChevron) reopenedByClick = Date.now();
            return;
        }
        var toggle = event.target && event.target.closest ? event.target.closest('[data-oc-split-toggle]') : null;
        if (!toggle) return;
        var target = rowsOf(toggle.getAttribute('data-oc-split-toggle'))[0];
        if (target && handleShown(target)) setOpen(target, !isOpen(target));
    });

    // Alt+Backslash (remappable in Settings -> Keyboard). Not while typing, not at stacked widths, not in focus mode.
    var railRegistered = false;
    function railShortcut() {
        if (railRegistered) return true;
        if (!window.keymap || !window.keymap.register) return false;
        railRegistered = true;
        window.keymap.register({
            id: 'split.rail', scope: 'global', keys: ['Alt+Backslash'], label: 'Collapse or restore the right-hand panel column',
            typingGuard: true,
            handler: function (event) {
                if (document.documentElement.classList.contains('oc-frame-focus')) return;
                var t = document.querySelector('[data-oc-split-toggle]');
                var row = t ? rowsOf(t.getAttribute('data-oc-split-toggle'))[0] : document.querySelector('[data-oc-split]');
                if (!row || !handleShown(row)) return; // stacked: nothing to collapse, and no handle to bring it back
                event.preventDefault();
                setOpen(row, !isOpen(row));
            }
        });
        return true;
    }
    // keymap.js may load after this file: try now, then once the document (and every deferred script) is parsed.
    if (!railShortcut()) document.addEventListener('DOMContentLoaded', railShortcut);

    // An app that has not added data-oc-split-open to its row (the recommended way, since it avoids a
    // flash of the open rail): take the state from the handle's server-rendered aria-expanded. Never saves.
    function syncOpenFromHandles(root) {
        var scope = root && root.querySelectorAll ? root : document;
        var rows = Array.prototype.slice.call(scope.querySelectorAll('[data-oc-split]'));
        if (scope.matches && scope.matches('[data-oc-split]')) rows.unshift(scope);
        rows.forEach(function (row) {
            if (row.hasAttribute('data-oc-split-open')) return;
            var h = handleIn(row);
            var expanded = h && h.getAttribute('aria-expanded');
            if (expanded === 'true' || expanded === 'false') row.setAttribute('data-oc-split-open', expanded);
        });
    }
    function init(root) {
        syncOpenFromHandles(root);
        refreshAll(root);
        // A swap may bring in only the handle's wrapper (or anything inside a row): the enclosing row
        // must still be refreshed, or the new wrapper never gets data-oc-split-keep.
        var enclosing = root && root.closest ? root.closest('[data-oc-split]') : null;
        if (enclosing && enclosing !== root) { syncOpenFromHandles(enclosing); refreshRow(enclosing); }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(document); });
    else init(document);
    // Entering or leaving focus mode changes which handles are displayed: measure again either way.
    // (Ordinary rows keep their last answer while focus is on; see refreshRow.)
    if (window.MutationObserver) {
        var wasFocus = document.documentElement.classList.contains('oc-frame-focus');
        new MutationObserver(function () {
            var now = document.documentElement.classList.contains('oc-frame-focus');
            if (wasFocus !== now) refreshAll(document);
            wasFocus = now;
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }
    // A master-detail placement change (master-detail.js) shows or hides the handle: measure again.
    document.addEventListener('oconeco:layout-change', function (event) {
        if (event.detail && event.detail.placement) refreshAll(document);
    });
    document.addEventListener('htmx:load', function (event) { init(event.target); });

    document.addEventListener('pointerdown', delegate(onPointerdown));
    document.addEventListener('dblclick', delegate(onDblclick));
    document.addEventListener('focusin', function (event) {
        var handle = handleFrom(event);
        if (!handle || handle.ocSplitKeys) return;
        handle.ocSplitKeys = true; // an expando, not a data- attribute, so cloned/restored DOM rebinds
        handle.addEventListener('keydown', onKeydown);
    });
})();
