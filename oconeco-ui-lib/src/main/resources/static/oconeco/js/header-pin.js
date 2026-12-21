/**
 * Header pinning variants (oconeco-ui#197, EXPERIMENT; see css/header-pin.css for the contract).
 *
 * The app renders `data-header="always|scroll|large"` on <html> (its saved choice) and marks its
 * site header `data-site-header`. At `lg` (1024px) and up the CSS alone does the work. Below `lg`
 * ("scroll" and "large" only) this script hides the header when the user scrolls down and brings
 * it back as soon as they scroll up, by setting two attributes on the header that the CSS styles:
 *   data-header-hidden   slide the header up out of view (a transform; its slot in the page flow
 *                        never changes, so nothing else moves)
 *   data-header-peek     "scroll" only: pin the header at the top (it is otherwise left behind by
 *                        the page) so the menu button can be reached after a scroll up
 *
 * Rules: a passive scroll listener + requestAnimationFrame; direction changes count only after
 * 8px of movement the same way, so a jittery finger does not flicker it; always visible at the
 * very top of the page; kept visible while a text field in it has focus or a menu in it is open;
 * a focus that lands in it (Tab, or "/" to the omnibar) brings it back. Reduced motion is handled
 * in the CSS (no transition, so hide and show are instant).
 *
 * Also: a change on `input[data-header-pin]` (the oconeco/header-pin fragment) sets `data-header`
 * on <html> at once and fires a bubbling `oconeco:header-pin` {mode} event on document. Saving the
 * choice is the form's own hx-post, not this file. Delegated once; no re-wiring after htmx swaps.
 */
(function () {
    'use strict';
    if (window.__ocHeaderPinDelegated) return;
    window.__ocHeaderPinDelegated = true;

    var THRESHOLD = 8;      // px of same-direction scroll before the header reacts
    var SLIDE_MS = 220;     // a little over the 0.2s CSS slide
    var VALID = { always: 1, scroll: 1, large: 1 };
    var root = document.documentElement;
    var lg = window.matchMedia('(min-width: 1024px)');
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

    var header = null;
    var lastY = 0;
    var run = 0;            // signed px scrolled in the current direction
    var queued = false;
    var peekTimer = 0;

    function mode() {
        var m = root.getAttribute('data-header');
        return VALID[m] ? m : 'always';
    }
    function getHeader() {
        if (!header || !header.isConnected) header = document.querySelector('[data-site-header]');
        return header;
    }
    function scrollY() {
        return Math.max(0, window.pageYOffset || root.scrollTop || 0);
    }
    // Only "scroll" and "large", only below lg, move the header; everything else is CSS or the app.
    function moves() {
        return !lg.matches && mode() !== 'always';
    }

    function clear(h) {
        clearTimeout(peekTimer);
        h.removeAttribute('data-header-hidden');
        h.removeAttribute('data-header-peek');
    }

    // The user is working in the header: a text field has focus, or a menu / the drawer is open.
    function busy(h) {
        var a = document.activeElement;
        if (a && a !== document.body && h.contains(a) &&
            a.matches('input:not([type=radio]):not([type=checkbox]):not([type=button]):not([type=submit]), textarea, select, [contenteditable]')) {
            return true;
        }
        if (h.querySelector('[aria-expanded="true"]')) return true;
        try { if (h.querySelector(':popover-open')) return true; } catch (e) { /* no :popover-open here */ }
        return false;
    }

    function show(h) {
        clearTimeout(peekTimer);
        if (mode() === 'scroll') h.setAttribute('data-header-peek', '');
        h.removeAttribute('data-header-hidden');
    }
    function hide(h) {
        h.setAttribute('data-header-hidden', '');
        if (mode() === 'scroll') {
            // Leave the peek pin on until the slide has finished, or the header would vanish at once.
            clearTimeout(peekTimer);
            peekTimer = setTimeout(function () { h.removeAttribute('data-header-peek'); }, reduced.matches ? 0 : SLIDE_MS);
        }
    }
    var isHidden = function (h) { return h.hasAttribute('data-header-hidden'); };
    var isPeeking = function (h) { return h.hasAttribute('data-header-peek'); };

    function update() {
        queued = false;
        var h = getHeader();
        if (!h) return;
        var y = scrollY();
        if (!moves()) {
            if (isHidden(h) || isPeeking(h)) clear(h);
            lastY = y;
            run = 0;
            return;
        }
        var dy = y - lastY;
        lastY = y;
        if (y <= 0) { clear(h); run = 0; return; }   // top of the page: always shown
        if (dy === 0) return;
        if ((dy > 0) !== (run > 0)) run = 0;
        run += dy;
        if (run >= THRESHOLD && busy(h)) {
            // The user is working in the header: keep it on screen. In "scroll" it would otherwise
            // be left behind by the page, so pin it; in "large" it is pinned already.
            if (mode() === 'scroll' && !isPeeking(h)) show(h);
        } else if (run >= THRESHOLD) {
            if (mode() === 'scroll' && y < h.offsetHeight) {
                // Still within the header's own height: let it scroll away with the page.
                if (isHidden(h) || isPeeking(h)) clear(h);
            } else if (!isHidden(h)) {
                hide(h);
            }
        } else if (run <= -THRESHOLD) {
            if (isHidden(h) || (mode() === 'scroll' && !isPeeking(h) && y >= h.offsetHeight)) show(h);
        }
    }

    function schedule() {
        if (queued) return;
        queued = true;
        window.requestAnimationFrame(update);
    }

    // Start over: after the variant changes, the breakpoint is crossed, or the page loads at a
    // restored scroll position. "scroll" below lg parks the header hidden when it is already above
    // the viewport, so the first scroll up slides it in instead of popping it.
    function reset() {
        var h = getHeader();
        lastY = scrollY();
        run = 0;
        if (!h) return;
        clear(h);
        if (moves() && mode() === 'scroll' && lastY >= h.offsetHeight && h.offsetHeight > 0) {
            // Parked above the viewport, unless the user is in one of its menus (the picker lives
            // there): then keep it pinned so the menu does not vanish under their finger.
            if (busy(h)) h.setAttribute('data-header-peek', '');
            else h.setAttribute('data-header-hidden', '');
        }
    }

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    var onBreakpoint = function () { reset(); };
    if (lg.addEventListener) lg.addEventListener('change', onBreakpoint);
    else if (lg.addListener) lg.addListener(onBreakpoint);
    new MutationObserver(reset).observe(root, { attributes: true, attributeFilter: ['data-header'] });
    document.addEventListener('DOMContentLoaded', reset);
    window.addEventListener('load', reset);
    document.addEventListener('htmx:beforeCleanupElement', function (event) {
        var el = (event.detail && event.detail.elt) || event.target;
        if (header && el && el.contains && el.contains(header)) {
            header = null;
        }
    });
    reset();

    // Keyboard or "/" focus into a hidden header brings it back.
    document.addEventListener('focusin', function (event) {
        var h = getHeader();
        if (h && moves() && h.contains(event.target) && (isHidden(h) || (mode() === 'scroll' && !isPeeking(h) && scrollY() >= h.offsetHeight))) {
            show(h);
        }
    });

    document.addEventListener('change', function (event) {
        var input = event.target.closest && event.target.closest('input[data-header-pin]');
        if (!input) return;
        var value = VALID[input.value] ? input.value : 'always';
        root.setAttribute('data-header', value);
        document.dispatchEvent(new CustomEvent('oconeco:header-pin', { bubbles: true, detail: { mode: value } }));
    });
})();
