/**
 * highlight.js -- "help me find" landing for page actions (corpusminder#3408, policy section 8 rule 6).
 *
 * The Ctrl-K palette lists page actions (nav registry entries of kind ACTION) but never runs them:
 * picking one opens its page with `?ocHighlight=<element id>`. On such a page load this file
 *   1. strips `ocHighlight` from the URL (history.replaceState), so a reload or a shared link
 *      does not flash again;
 *   2. reveals the page's own menu entry: the first link in the menu whose path is this page's,
 *      inside `[data-oc-nav]` (else `.sidebar-nav`, else the first `<nav>`). Closed `<details>`
 *      around it are opened, it gets `aria-current="page"` and is scrolled into view. When no such
 *      link exists and the page has a `[data-oc-nav-complete]` control (the Focused/Complete
 *      menu's "Complete" button), that control is clicked once and the lookup retried after the
 *      next htmx swap settles;
 *   3. finds the element with that id (waiting up to WAIT_MS for HTMX-loaded panels), scrolls it
 *      into view, focuses it without scrolling, and draws a pulsing outline for HIGHLIGHT_MS
 *      (a static outline under prefers-reduced-motion);
 *   4. if the element is missing or hidden, shows a toast with the action's `requires` hint
 *      ("Select a node first"). The palette hands the hint over through sessionStorage
 *      (`rememberHint`) because the landing page has no registry of its own.
 *
 * Nothing here clicks, submits or posts anything on the page except the menu's own Complete toggle.
 *
 * API: window.ocHighlight.highlight(id[, {hint}]) -- the same treatment for an element on the
 * current page; window.ocHighlight.rememberHint(id, hint) -- called by command-palette.js.
 */
(function () {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocHighlightLoaded) return;
    window.__ocHighlightLoaded = true;

    var PARAM = 'ocHighlight';
    var HINT_KEY = 'oconeco.highlight.hint';
    var HIGHLIGHT_MS = 5000;
    var WAIT_MS = 3000;
    var POLL_MS = 100;
    var CLASS = 'oc-highlight';
    var DEFAULT_HINT = 'That control is not showing on this page right now.';

    function reducedMotion() {
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }

    function injectStyle() {
        if (document.getElementById('oc-highlight-style')) {
            return;
        }
        var style = document.createElement('style');
        style.id = 'oc-highlight-style';
        style.textContent =
            '.' + CLASS + '{outline:3px solid var(--accent,#4f46e5)!important;outline-offset:3px;border-radius:4px;' +
            'animation:oc-highlight-pulse 1s ease-in-out 5}' +
            '@keyframes oc-highlight-pulse{0%,100%{outline-color:var(--accent,#4f46e5);outline-offset:3px}' +
            '50%{outline-color:transparent;outline-offset:7px}}' +
            '@media (prefers-reduced-motion:reduce){.' + CLASS + '{animation:none}}';
        document.head.appendChild(style);
    }

    function storage() {
        try { return window.sessionStorage; } catch (e) { return null; }
    }

    function rememberHint(id, hint) {
        var s = storage();
        if (!s || !id) {
            return;
        }
        try {
            if (hint) {
                s.setItem(HINT_KEY, JSON.stringify({ id: String(id), hint: String(hint) }));
            } else {
                s.removeItem(HINT_KEY);
            }
        } catch (e) { /* storage full or blocked: the default hint still shows */ }
    }

    function takeHint(id) {
        var s = storage();
        if (!s) {
            return null;
        }
        try {
            var raw = s.getItem(HINT_KEY);
            s.removeItem(HINT_KEY);
            var parsed = raw ? JSON.parse(raw) : null;
            return parsed && parsed.id === String(id) ? parsed.hint : null;
        } catch (e) {
            return null;
        }
    }

    function isShown(el) {
        return !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    }

    function notify(text) {
        if (window.toast && typeof window.toast.info === 'function') {
            window.toast.info(text);
            return;
        }
        // An app without toast.js: a small self-removing note, announced politely.
        var note = document.createElement('div');
        note.setAttribute('role', 'status');
        note.className = 'oc-highlight-note';
        note.style.cssText = 'position:fixed;right:1rem;bottom:1rem;z-index:80;max-width:22rem;padding:.5rem .75rem;' +
            'border-radius:.5rem;background:var(--surface,#fff);color:var(--ink,#111);border:1px solid var(--line-strong,#ccc);' +
            'box-shadow:0 4px 12px rgba(0,0,0,.15);font-size:.875rem';
        note.textContent = text;
        document.body.appendChild(note);
        setTimeout(function () { note.remove(); }, HIGHLIGHT_MS);
    }

    function mark(el) {
        injectStyle();
        el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
        if (typeof el.focus === 'function') {
            try { el.focus({ preventScroll: true }); } catch (e) { /* not focusable: the outline is enough */ }
        }
        el.classList.add(CLASS);
        setTimeout(function () { el.classList.remove(CLASS); }, HIGHLIGHT_MS);
    }

    /** Polls for the element (HTMX panels may load after the page), then marks it or shows the hint. */
    function highlight(id, opts) {
        var hint = (opts && opts.hint) || DEFAULT_HINT;
        var started = Date.now();
        (function attempt() {
            var el = document.getElementById(id);
            if (isShown(el)) {
                mark(el);
                return;
            }
            if (Date.now() - started >= WAIT_MS) {
                notify(hint);
                return;
            }
            setTimeout(attempt, POLL_MS);
        })();
    }

    function menuRoot() {
        return document.querySelector('[data-oc-nav]') || document.querySelector('.sidebar-nav') || document.querySelector('nav');
    }

    function menuLinkForPage(root) {
        if (!root) {
            return null;
        }
        var links = root.querySelectorAll('a[href]');
        for (var i = 0; i < links.length; i++) {
            try {
                var url = new URL(links[i].getAttribute('href'), location.href);
                if (url.origin === location.origin && url.pathname === location.pathname) {
                    return links[i];
                }
            } catch (e) { /* an unparsable href is not this page */ }
        }
        return null;
    }

    function showMenuLink(link) {
        for (var node = link.parentElement; node; node = node.parentElement) {
            if (node.tagName === 'DETAILS' && !node.open) {
                node.open = true;
            }
        }
        link.setAttribute('aria-current', 'page');
        link.scrollIntoView({ block: 'nearest' });
    }

    /** Reveals this page's menu entry, switching the menu to Complete once if Focused hides it. */
    function revealMenu() {
        var link = menuLinkForPage(menuRoot());
        if (link) {
            showMenuLink(link);
            return;
        }
        var complete = document.querySelector('[data-oc-nav-complete]');
        if (!complete) {
            return;
        }
        var done = false;
        var retry = function () {
            if (done) {
                return;
            }
            done = true;
            document.body.removeEventListener('htmx:afterSettle', retry);
            var again = menuLinkForPage(menuRoot());
            if (again) {
                showMenuLink(again);
            }
        };
        document.body.addEventListener('htmx:afterSettle', retry);
        setTimeout(retry, WAIT_MS); // no htmx, or the swap never came: try once more anyway
        complete.click();
    }

    function stripParam() {
        var url = new URL(location.href);
        url.searchParams.delete(PARAM);
        history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }

    function onLoad() {
        var id;
        try {
            id = new URL(location.href).searchParams.get(PARAM);
        } catch (e) {
            return;
        }
        if (!id) {
            return;
        }
        stripParam();
        revealMenu();
        highlight(id, { hint: takeHint(id) });
    }

    window.ocHighlight = { highlight: highlight, rememberHint: rememberHint };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', onLoad);
    } else {
        onLoad();
    }
    // Content swapped in by htmx (UI-TPL-07, oconeco-ui#335): the load-once guard stops a repeated script run from
    // calling onLoad, so run it on htmx's load event. A repeat is harmless: the first run strips the URL param.
    document.addEventListener('htmx:load', onLoad);
})();
