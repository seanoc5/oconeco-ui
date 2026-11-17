/**
 * split.js -- the column splitter for oconeco/split :: handle (see that fragment's comment for the
 * markup). A row [data-oc-split="<id>"] holds a start column [data-oc-split-start], the handle
 * [data-oc-split-handle] and the rest. The start column's width is the row's CSS variable
 * --oc-split-start (a percentage); this file only changes that variable, the handle's
 * aria-valuenow, and saves the result.
 *
 * Large screens only: below 64rem (Tailwind's lg) the handle is hidden by CSS and every input here
 * is ignored.
 *
 * Keys: ArrowLeft/ArrowRight move 2%, Home/End go to the min/max. These listen on the handle
 * element itself, never the document: keymap.js's own header exempts a widget that owns arrow
 * keys scoped to itself, and a focused role="separator" is that (WAI-ARIA window splitter pattern).
 * Nothing here is a page shortcut, so nothing is registered with keymap.js.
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

    var LG = '(min-width: 64rem)';
    var STEP = 2;

    function csrfHeaders() {
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        var headers = { 'Content-Type': 'application/json' };
        if (tokenEl && headerEl) headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        return headers;
    }

    function save(splitId, pct) {
        var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
        if (!meta || !meta.content || !splitId) return;
        fetch(meta.content, {
            method: 'PUT', credentials: 'same-origin', headers: csrfHeaders(),
            body: JSON.stringify({ panelId: splitId, widthPct: pct })
        }).catch(function () { /* a lost save only costs the remembered width */ });
    }

    function isLarge() { return window.matchMedia(LG).matches; }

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

    /** Sets the start column to [pct] (clamped, whole percent) and returns what it set. */
    function apply(row, handle, pct) {
        var b = bounds(row);
        var clamped = Math.round(Math.min(b.max, Math.max(b.min, pct)));
        row.style.setProperty('--oc-split-start', clamped + '%');
        handle.setAttribute('aria-valuenow', String(clamped));
        handle.setAttribute('aria-valuemin', String(b.min));
        handle.setAttribute('aria-valuemax', String(b.max));
        return clamped;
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
        if (!row || !isLarge()) return;
        var b = bounds(row);
        var now = current(row, handle);
        var next;
        switch (event.key) {
            case 'ArrowLeft': next = now - STEP; break;
            case 'ArrowRight': next = now + STEP; break;
            case 'Home': next = b.min; break;
            case 'End': next = b.max; break;
            default: return;
        }
        event.preventDefault();
        var set = apply(row, handle, next);
        if (set !== now) saveSoon(row.dataset.ocSplit, set);
    }

    function onPointerdown(event) {
        var handle = event.currentTarget;
        var row = rowOf(handle);
        if (!row || !isLarge() || event.button !== 0) return;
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

    function onDblclick(event) {
        var handle = event.currentTarget;
        var row = rowOf(handle);
        if (!row || !isLarge()) return;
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
                 key: event.key, preventDefault: function () { event.preventDefault(); } });
        };
    }

    document.addEventListener('pointerdown', delegate(onPointerdown));
    document.addEventListener('dblclick', delegate(onDblclick));
    document.addEventListener('focusin', function (event) {
        var handle = handleFrom(event);
        if (!handle || handle.ocSplitKeys) return;
        handle.ocSplitKeys = true; // an expando, not a data- attribute, so cloned/restored DOM rebinds
        handle.addEventListener('keydown', onKeydown);
    });
})();
