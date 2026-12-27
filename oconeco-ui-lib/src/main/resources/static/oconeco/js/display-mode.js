/**
 * Clean / Detailed display mode (oconeco-ui#4, fand-app ADR 0024 section 6). The radios in
 * templates/oconeco/display-mode.html carry `data-display-mode`; a change sets `data-display` on
 * the target (<body> for scope "user", the nearest card/section/table for scope "card", removed
 * for "inherit") and fires a bubbling `oconeco:display-mode` event {scope, mode} on it. CSS does
 * the rest (display-taxonomy.css): the custom properties inherit, so the nearest ancestor wins.
 * Persisting the user's default is the form's own hx-post, not this file. Delegated on `document`
 * once, so it needs no re-wiring after htmx swaps.
 *
 * Two behaviours beyond the attribute switch:
 *  - Position: an open `[popover]` is centred or pinned top-left by the UA/preflight styles
 *    (`inset: 0; margin: auto`, or margin reset to 0 by Tailwind 4), never under its button. Like
 *    hover-card.js, this resets inset/margin and pins the menu under the button that opened it
 *    (flipped above when it would run off the bottom, clamped to the viewport sides).
 *  - Enter: Enter on a radio can implicitly submit a surrounding form in some engines and reload
 *    the page. It is blocked on the radios; arrows/Space still select, Esc still closes.
 */
(function () {
    'use strict';
    if (window.__ocDisplayModeDelegated) return;
    window.__ocDisplayModeDelegated = true;

    var MARGIN = 8;
    var openMenu = null;

    function buttonFor(menu) {
        if (!menu.id || !window.CSS || !CSS.escape) return null;
        return document.querySelector('[popovertarget="' + CSS.escape(menu.id) + '"]');
    }

    function position(menu) {
        var button = buttonFor(menu);
        if (!button) return;
        var rect = button.getBoundingClientRect();
        // Reset what the UA popover rule (inset: 0; margin: auto) and app preflights leave behind.
        menu.style.position = 'fixed';
        menu.style.inset = 'auto';
        menu.style.margin = '0';
        var width = menu.offsetWidth;   // 0 until the popover is shown; the toggle pass re-runs this
        var height = menu.offsetHeight;
        var left = rect.left;
        if (width && left + width > window.innerWidth - MARGIN) left = rect.right - width;
        left = Math.max(MARGIN, left);
        var top = rect.bottom + MARGIN;
        if (height && top + height > window.innerHeight - MARGIN && rect.top - MARGIN - height >= MARGIN) {
            top = rect.top - MARGIN - height;
        }
        menu.style.left = left + 'px';
        menu.style.top = top + 'px';
    }

    // `beforetoggle` and `toggle` do not bubble; capture them on document. First pass places the
    // menu before it has a size (a guess, so it is kept invisible), second pass (once it has a
    // size) flips/clamps it and reveals it. Without the hiding, a menu near the right or bottom
    // edge can paint once at the guessed spot and then jump.
    document.addEventListener('beforetoggle', function (event) {
        if (event.target.classList && event.target.classList.contains('oc-display-menu')) {
            if (event.newState === 'open') {
                event.target.style.visibility = 'hidden';
                position(event.target);
            } else {
                event.target.style.visibility = '';
            }
        }
    }, true);
    document.addEventListener('toggle', function (event) {
        var menu = event.target;
        if (!menu.classList || !menu.classList.contains('oc-display-menu')) return;
        if (event.newState === 'open') {
            openMenu = menu;
            position(menu);
            menu.style.visibility = '';
        } else if (openMenu === menu) {
            openMenu = null;
        }
    }, true);
    function reposition() { if (openMenu) position(openMenu); }
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    document.addEventListener('htmx:beforeCleanupElement', function (event) {
        var el = (event.detail && event.detail.elt) || event.target;
        if (openMenu && el && el.contains && el.contains(openMenu)) {
            openMenu = null;
        }
    });

    document.addEventListener('keydown', function (event) { // keymap-exempt: only stops Enter submitting a focused input[data-display-mode]
        if (event.key !== 'Enter') return;
        var t = event.target;
        if (t && t.matches && t.matches('input[data-display-mode]')) event.preventDefault();
    });

    document.addEventListener('change', function (event) {
        var input = event.target.closest && event.target.closest('input[data-display-mode]');
        if (!input) return;
        var form = input.form || input.closest('form');
        var scope = (form && form.dataset.displayScope) || 'user';
        var target = scope === 'user'
            ? document.body
            : input.closest('[data-display-card], section, table');
        // The popover lives inside its card; if it was moved out, fall back to no-op.
        if (!target) return;
        var mode = input.value;
        if (mode === 'clean' || mode === 'detailed') {
            target.setAttribute('data-display', mode);
        } else {
            target.removeAttribute('data-display');
        }
        target.dispatchEvent(new CustomEvent('oconeco:display-mode',
            { bubbles: true, detail: { scope: scope, mode: mode } }));
    });
})();
