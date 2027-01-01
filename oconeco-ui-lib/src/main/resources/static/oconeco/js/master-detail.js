/**
 * master-detail.js -- the next-to / below placement toggle for oconeco/master-detail (oconeco-ui#273).
 * See that fragment for the markup and master-detail.css for the layout rules. The width split
 * between the two cards is split.js's (same row, same id); this file only owns the placement.
 *
 * Placement is the row attribute data-oc-md-placement ("next-to" or "below"). A click on a
 * [data-oc-md-toggle="<id>"] button, or Alt+Shift+Backslash (keymap id md.placement, focus mode at
 * xl and up only), flips it on every row of that id, updates every toggle of that id (aria-pressed
 * is "true" while below, and the label names the next action), saves {panelId: <id>, placement} to <meta name="oconeco-panel-prefs-url">
 * (PanelState.placement, never localStorage, policy G2) and fires the bubbling
 * `oconeco:layout-change` ({splitId, placement}) so panel.js and table-expand.js refit.
 * Nothing is moved in the DOM, so content HTMX loaded into the details card survives.
 */
(function () {
    'use strict';
    if (window.__ocMasterDetailLoaded) return; // fand-app re-runs scripts inside a swapped <main>
    window.__ocMasterDetailLoaded = true;

    var XL = '(min-width: 80rem)';

    function csrfHeaders() {
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        var headers = { 'Content-Type': 'application/json' };
        if (tokenEl && headerEl) headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        return headers;
    }

    function save(id, placement) {
        var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
        if (!meta || !meta.content || !id) return;
        fetch(meta.content, {
            method: 'PUT', credentials: 'same-origin', headers: csrfHeaders(),
            body: JSON.stringify({ panelId: id, placement: placement })
        }).catch(function () { /* a lost save only costs the remembered placement */ });
    }

    function rowsOf(id) {
        var all = document.querySelectorAll('[data-oc-md]');
        var out = [];
        for (var i = 0; i < all.length; i++) if (all[i].getAttribute('data-oc-split') === id) out.push(all[i]);
        return out;
    }

    function isBelow(row) { return row.getAttribute('data-oc-md-placement') === 'below'; }

    function setPlacement(id, placement) {
        var rows = rowsOf(id);
        rows.forEach(function (r) { r.setAttribute('data-oc-md-placement', placement); });
        document.querySelectorAll('[data-oc-md-toggle]').forEach(function (b) {
            if (b.getAttribute('data-oc-md-toggle') !== id) return;
            b.setAttribute('aria-pressed', placement === 'below' ? 'true' : 'false');
            var label = b.querySelector('[data-oc-md-label]'); // names the action the next click takes
            if (label) label.textContent = placement === 'below' ? 'Details next to list' : 'Details below list';
        });
        save(id, placement);
        document.dispatchEvent(new CustomEvent('oconeco:layout-change', { detail: { splitId: id, placement: placement } }));
    }

    function toggle(id) {
        var first = rowsOf(id)[0];
        if (!first) return;
        setPlacement(id, isBelow(first) ? 'next-to' : 'below');
    }

    document.addEventListener('click', function (event) {
        var btn = event.target && event.target.closest ? event.target.closest('[data-oc-md-toggle]') : null;
        if (btn) toggle(btn.getAttribute('data-oc-md-toggle'));
    });

    var registered = false;
    function register() {
        if (registered) return true;
        if (!window.keymap || !window.keymap.register) return false;
        registered = true;
        window.keymap.register({
            id: 'md.placement', scope: 'global', keys: ['Alt+Shift+Backslash'], typingGuard: true,
            label: 'Details card next to the list or below it (focus mode, wide screens)',
            handler: function (event) {
                if (!document.documentElement.classList.contains('oc-frame-focus') || !window.matchMedia(XL).matches) return;
                var row = document.querySelector('[data-oc-md]');
                if (!row) return;
                event.preventDefault();
                toggle(row.getAttribute('data-oc-split'));
            }
        });
        return true;
    }
    if (!register()) document.addEventListener('DOMContentLoaded', register);
})();
