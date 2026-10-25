/**
 * Generic click-to-toggle for a hidden detail row, keyed by id (issue #1138) -- the same pattern
 * AdminNavigationController's nav-row-toggle inline <script> uses, extracted to a shared static
 * file so a new page doesn't need its own inline <script> for it (ui-lint's inline_script
 * ratchet). A button carries `data-row-toggle="<target-id>"`; clicking it toggles that target's
 * `hidden` class. Delegated on `document` once, so it works across htmx swaps with no re-wiring.
 */
(function () {
    'use strict';
    if (window.__rowDetailToggleDelegated) return;
    window.__rowDetailToggleDelegated = true;
    document.addEventListener('click', function (event) {
        var btn = event.target.closest('[data-row-toggle]');
        if (!btn) return;
        var el = document.getElementById(btn.dataset.rowToggle);
        if (el) el.classList.toggle('hidden');
    });
})();
