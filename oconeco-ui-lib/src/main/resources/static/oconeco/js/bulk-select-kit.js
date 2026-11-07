/**
 * ui/table kit's bulk-select checkbox column + bulk-action bar (issue #1282). Acts only inside a
 * table[data-bulk-select="kit"] -- i.e. only a table built with TableModelBuilder.selectable() --
 * so the unrelated admin/corpus-vocabulary-triage page (still on the older bulk-select.js) is
 * untouched.
 *
 * Every row checkbox POST (promote/skip-batch/...) is plain htmx (hx-post/hx-include/hx-target),
 * so this file never issues a fetch or dispatches a toast itself -- htmx's own HX-Trigger handling
 * and undo-toast.js already cover that (see oconeco/table.html's header comment). This file's
 * only job is keeping the header checkbox, the bar's visibility/count, and the row checkboxes in
 * sync with each other, plus the `x` keyboard shortcut.
 *
 * Delegated on `document` (change/click), same precedent as bulk-select.js -- no re-wiring needed
 * after an htmx swap replaces a table's rows or even the whole `#<tableId>-wrap`. Keyboard
 * shortcuts go through the shared window.keymap registry (#1067); this file never binds its own
 * key-press listener (see CLAUDE.md's UI section on that ratchet).
 */
(function () {
    'use strict';
    if (window.__bulkSelectKitDelegated) return;
    window.__bulkSelectKitDelegated = true;

    function getTable(el) {
        return el.closest('table[data-bulk-select="kit"]');
    }

    function getBar(table) {
        return document.getElementById(table.id + '-bulk-bar');
    }

    function getHeaderCheckbox(table) {
        return table.querySelector('thead [data-bulk-select-all-page]');
    }

    function getRowCheckboxes(table) {
        return Array.from(table.querySelectorAll('tbody [data-bulk-row-checkbox]'));
    }

    function refreshBar(table) {
        var bar = getBar(table);
        if (!bar) return;
        var boxes = getRowCheckboxes(table);
        var checkedCount = boxes.filter(function (cb) { return cb.checked; }).length;

        var countEl = bar.querySelector('[data-bulk-count]');
        if (countEl) countEl.textContent = checkedCount + ' selected';
        bar.classList.toggle('hidden', checkedCount === 0);
        bar.classList.toggle('flex', checkedCount > 0);

        var headerCb = getHeaderCheckbox(table);
        if (headerCb) {
            headerCb.checked = boxes.length > 0 && checkedCount === boxes.length;
            headerCb.indeterminate = checkedCount > 0 && checkedCount < boxes.length;
        }
    }

    document.addEventListener('change', function (event) {
        var target = event.target;
        if (target.matches && target.matches('[data-bulk-row-checkbox]')) {
            var table = getTable(target);
            if (table) refreshBar(table);
            return;
        }
        if (target.matches && target.matches('[data-bulk-select-all-page]')) {
            var pageTable = getTable(target) || target.closest('table');
            if (!pageTable) return;
            var checked = target.checked;
            getRowCheckboxes(pageTable).forEach(function (cb) { cb.checked = checked; });
            refreshBar(pageTable);
        }
    });

    // htmx's history snapshot is an innerHTML string: it keeps the bar's "N selected" text and
    // visibility but not the checkboxes' live `checked` state, so a cache-hit Back would show a bar
    // for ticks that are gone (its buttons then POST no ids). Recompute from the boxes (issue #21).
    document.addEventListener('htmx:historyRestore', function () {
        document.querySelectorAll('table[data-bulk-select="kit"]').forEach(refreshBar);
    });

    document.addEventListener('click', function (event) {
        var clearBtn = event.target.closest('[data-bulk-clear]');
        if (!clearBtn) return;
        var tableId = clearBtn.dataset.bulkTable;
        var table = tableId ? document.getElementById(tableId) : null;
        if (!table) return;
        getRowCheckboxes(table).forEach(function (cb) { cb.checked = false; });
        var headerCb = getHeaderCheckbox(table);
        if (headerCb) {
            headerCb.checked = false;
            headerCb.indeterminate = false;
        }
        refreshBar(table);
    });

    if (!window.keymap) return;

    function isTypingTarget(target) {
        if (!target) return false;
        var tag = (target.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || !!target.isContentEditable;
    }

    window.keymap.register({
        id: 'bulk-select-kit.toggle-row',
        scope: 'table',
        keys: ['x'],
        label: 'Select/deselect the focused row',
        handler: function (event) {
            if (isTypingTarget(event.target)) return;
            var active = document.activeElement;
            var row = active && active.closest ? active.closest('table[data-bulk-select="kit"] tbody tr') : null;
            if (!row) return;
            var checkbox = row.querySelector('[data-bulk-row-checkbox]');
            if (!checkbox) return;
            event.preventDefault();
            checkbox.checked = !checkbox.checked;
            checkbox.dispatchEvent(new Event('change', { bubbles: true }));
        }
    });
})();
