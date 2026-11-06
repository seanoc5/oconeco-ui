/**
 * Clean / Detailed display mode (oconeco-ui#4, fand-app ADR 0024 section 6). The radios in
 * templates/oconeco/display-mode.html carry `data-display-mode`; a change sets `data-display` on
 * the target (<body> for scope "user", the nearest card/section/table for scope "card", removed
 * for "inherit") and fires a bubbling `oconeco:display-mode` event {scope, mode} on it. CSS does
 * the rest (display-taxonomy.css): the custom properties inherit, so the nearest ancestor wins.
 * Persisting the user's default is the form's own hx-post, not this file. Delegated on `document`
 * once, so it needs no re-wiring after htmx swaps.
 */
(function () {
    'use strict';
    if (window.__ocDisplayModeDelegated) return;
    window.__ocDisplayModeDelegated = true;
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
