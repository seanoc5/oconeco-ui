/**
 * oconeco/settings client behaviour (UI policy §6 "Settings pages", UI-FRS-16):
 *   - Live quick filter across all setting rows and their parent panels (`[data-settings-filter]`)
 *   - Keeps the override count (`[data-settings-override-count]`) and active filter in sync after
 *     every HTMX row swap or Undo replacement.
 *
 * Initialised through `htmx.onLoad` (when htmx is present) and on DOMContentLoaded so both full
 * loads and swapped fragments bind once without duplicate listeners.
 */
(function () {
    'use strict';

    if (window.__ocoSettingsLoaded) return;
    window.__ocoSettingsLoaded = true;

    function syncRoot(root) {
        if (!root || root.__ocoSettingsSyncing) return;
        root.__ocoSettingsSyncing = true;
        try {
            var filter = root.querySelector('[data-settings-filter]');
            var emptyNote = root.querySelector('[data-settings-empty]');
            var countEl = root.querySelector('[data-settings-override-count]');

            if (countEl) {
                var nextCount = String(root.querySelectorAll('[data-setting-row][data-setting-overridden="true"]').length);
                if (countEl.textContent !== nextCount) {
                    countEl.textContent = nextCount;
                }
            }

            var q = filter ? (filter.value || '').trim().toLowerCase() : '';
            var anyVisible = false;
            var panels = root.querySelectorAll('[data-panel]');
            if (panels.length > 0) {
                panels.forEach(function (panel) {
                    var visibleInPanel = 0;
                    panel.querySelectorAll('[data-setting-row]').forEach(function (row) {
                        var match = q === '' || (row.textContent || '').toLowerCase().indexOf(q) !== -1;
                        row.hidden = !match;
                        if (match) visibleInPanel++;
                    });
                    panel.hidden = visibleInPanel === 0;
                    if (visibleInPanel > 0) anyVisible = true;
                });
            } else {
                root.querySelectorAll('[data-setting-row]').forEach(function (row) {
                    var match = q === '' || (row.textContent || '').toLowerCase().indexOf(q) !== -1;
                    row.hidden = !match;
                    if (match) anyVisible = true;
                });
            }
            if (emptyNote) {
                emptyNote.hidden = anyVisible;
            }
        } finally {
            root.__ocoSettingsSyncing = false;
        }
    }

    function bindRoot(root) {
        if (!root || root.__ocoSettingsBound) return;
        root.__ocoSettingsBound = true;

        var filter = root.querySelector('[data-settings-filter]');
        if (filter) {
            filter.addEventListener('input', function () { syncRoot(root); });
        }

        // Keep override count and filter state accurate after both HTMX swaps and undo-toast outerHTML writes.
        if (typeof MutationObserver !== 'undefined') {
            var mo = new MutationObserver(function () { syncRoot(root); });
            mo.observe(root, { childList: true, subtree: true });
            root.__ocoSettingsMo = mo;
        }
    }

    function unbindRoot(root) {
        if (!root) return;
        if (root.__ocoSettingsMo) {
            root.__ocoSettingsMo.disconnect();
            delete root.__ocoSettingsMo;
        }
        delete root.__ocoSettingsBound;
    }

    document.addEventListener('htmx:beforeCleanupElement', function (event) {
        var el = (event.detail && event.detail.elt) || event.target;
        if (!el) return;
        if (el.matches && el.matches('[data-settings-root]')) unbindRoot(el);
        if (el.querySelectorAll) el.querySelectorAll('[data-settings-root]').forEach(unbindRoot);
    });

    function init(scope) {
        var container = scope && scope.querySelectorAll ? scope : document;
        if (container.matches && container.matches('[data-settings-root]')) {
            bindRoot(container);
            syncRoot(container);
        }
        container.querySelectorAll('[data-settings-root]').forEach(function (root) {
            bindRoot(root);
            syncRoot(root);
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { init(document); });
    } else {
        init(document);
    }

    if (window.htmx && typeof window.htmx.onLoad === 'function') {
        window.htmx.onLoad(function (el) {
            var root = el && el.closest ? el.closest('[data-settings-root]') : null;
            if (root) {
                bindRoot(root);
                syncRoot(root);
            } else {
                init(el);
            }
        });
    }
})();
