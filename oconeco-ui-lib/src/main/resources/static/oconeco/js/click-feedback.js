/**
 * Click feedback (oconeco-ui#189): one delegated listener that shows, at once, that the app saw a
 * click: a thin progress bar at the top of the page plus `aria-busy="true"` on the clicked element.
 * Load it once in the layout, with `css/click-feedback.css`; no per-template edits.
 *
 *   - Same-origin `<a href>` click (primary button, no modifier key, no `target=_blank`, no
 *     `download`, not `#...`, not `javascript:`) and `<form>` submit start the bar.
 *   - htmx: `htmx:beforeRequest` starts it, `htmx:afterRequest` (also fires on errors, unlike
 *     `afterSettle`, which a 204 or a failed swap never reaches) and `htmx:sendError`/`timeout`/
 *     `xhr:abort` end it. htmx itself puts `htmx-request` on the trigger; the CSS styles that.
 *   - The bar appears only after DELAY_MS, so a fast page never flickers. Nothing here blocks or
 *     delays the click: the listeners only observe, and the bar has `pointer-events: none`.
 *   - `pageshow` (also the back/forward cache) clears everything, since a restored page was
 *     frozen mid-click.
 *   - A navigation that never unloads the page (a file download, a `mailto:`-like handler) would
 *     leave the bar up, so every start expires on its own after MAX_MS.
 *
 * Opt out: put `data-no-progress` on an element or an ancestor (background polling, for one).
 * htmx polls (`hx-trigger` containing `every`) are skipped without it.
 */
(function () {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocClickFeedbackLoaded) return;
    window.__ocClickFeedbackLoaded = true;

    var DELAY_MS = 150;
    var MAX_MS = 45000;
    var FINISH_MS = 450;

    var active = new Map();      // token -> {el, owned, timer}
    var showTimer = null;
    var hideTimer = null;
    var bar = null;

    function ensureBar() {
        if (bar) return bar;
        bar = document.createElement('div');
        bar.className = 'oc-progress';
        bar.setAttribute('role', 'progressbar');
        bar.setAttribute('aria-label', 'Loading');
        bar.setAttribute('aria-valuetext', 'Loading…');
        bar.hidden = true;
        bar.innerHTML = '<span class="oc-progress__bar"></span>' +
            '<span class="oc-progress__label">Loading…</span>';
        document.body.appendChild(bar);
        return bar;
    }

    function showBar() {
        showTimer = null;
        if (!active.size || !document.body) return;
        var el = ensureBar();
        clearTimeout(hideTimer);
        el.classList.remove('is-on', 'is-done');
        el.hidden = false;
        void el.offsetWidth; // restart the width transition from 0
        el.classList.add('is-on');
    }

    function hideBar() {
        clearTimeout(showTimer);
        showTimer = null;
        if (!bar || bar.hidden) return;
        bar.classList.add('is-done');
        clearTimeout(hideTimer);
        hideTimer = setTimeout(function () {
            if (!active.size && bar) {
                bar.hidden = true;
                bar.classList.remove('is-on', 'is-done');
            }
        }, FINISH_MS);
    }

    function begin(token, el) {
        if (active.has(token)) return;
        var entry = { el: el || null, owned: false, timer: null };
        if (el && el.getAttribute('aria-busy') !== 'true') {
            el.setAttribute('aria-busy', 'true');
            entry.owned = true;
        }
        entry.timer = setTimeout(function () { end(token); }, MAX_MS);
        active.set(token, entry);
        if (active.size === 1 && showTimer === null) {
            showTimer = setTimeout(showBar, DELAY_MS);
        }
    }

    function end(token) {
        var entry = active.get(token);
        if (!entry) return;
        clearTimeout(entry.timer);
        if (entry.owned && entry.el) entry.el.removeAttribute('aria-busy');
        active.delete(token);
        if (!active.size) hideBar();
    }

    function endAll() {
        Array.from(active.keys()).forEach(end);
        hideBar();
    }

    function optedOut(el) {
        return !!(el && el.closest && el.closest('[data-no-progress]'));
    }

    function sameOriginPage(a) {
        if (a.protocol !== location.protocol || a.host !== location.host) return false;
        // Same document, only the hash differs: the browser scrolls, nothing loads.
        return !(a.pathname === location.pathname && a.search === location.search && a.hash);
    }

    document.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0 ||
            e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target.closest && e.target.closest('a[href]');
        if (!a || optedOut(a) || a.hasAttribute('download')) return;
        var target = a.getAttribute('target');
        if (target && target !== '_self') return;
        var href = a.getAttribute('href');
        if (!href || href.charAt(0) === '#' || /^\s*javascript:/i.test(href)) return;
        if (!sameOriginPage(a)) return;
        begin({}, a);
    });

    document.addEventListener('submit', function (e) {
        if (e.defaultPrevented) return;
        var form = e.target;
        var submitter = e.submitter || null;
        if (!form || optedOut(form)) return;
        var method = (submitter && submitter.getAttribute('formmethod')) || form.getAttribute('method');
        if (method && method.toLowerCase() === 'dialog') return;
        var target = (submitter && submitter.getAttribute('formtarget')) || form.getAttribute('target');
        if (target && target !== '_self') return;
        begin({}, submitter || form);
    });

    // ---- htmx -------------------------------------------------------------------------------
    var requestKey = function (e) { return (e.detail && e.detail.xhr) || e.target; };

    document.addEventListener('htmx:beforeRequest', function (e) {
        if (e.defaultPrevented) return; // cancelled: no request, so no afterRequest to end it
        var elt = (e.detail && e.detail.elt) || e.target;
        if (optedOut(elt)) return;
        var trigger = elt && elt.getAttribute && elt.getAttribute('hx-trigger');
        if (trigger && /(^|[\s,])every\s/.test(trigger)) return; // background poll
        begin(requestKey(e), elt);
    });
    ['htmx:afterRequest', 'htmx:afterSettle', 'htmx:sendError', 'htmx:timeout'].forEach(function (name) {
        document.addEventListener(name, function (e) { end(requestKey(e)); });
    });
    document.addEventListener('htmx:xhr:abort', function (e) {
        // The abort event carries no xhr in every htmx build; release whatever this element holds.
        end(requestKey(e));
        active.forEach(function (entry, token) { if (entry.el === e.target) end(token); });
    });

    window.addEventListener('pageshow', endAll);
})();
