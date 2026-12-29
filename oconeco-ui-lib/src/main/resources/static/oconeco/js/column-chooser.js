/**
 * column-chooser.js -- wires every oconeco/column-chooser :: chooser(table) instance on the
 * page (issue #1283, UI policy section 5 "Also standard"). See that fragment's own comment for
 * the DOM contract (data-column-chooser/-toggle/-panel/-checkbox, plus the page-level hidden
 * `cols` input, data-column-chooser-input) this file reads and writes.
 *
 * This file never calls htmx itself: toggling a checkbox recomputes the checked keys, writes
 * them into the nearest form's hidden `cols` input, and dispatches a native `change` event on
 * that input -- the page's own `hx-trigger="change"` on it (same pattern as the existing `sort`/
 * `size` fields) does the actual reload+push-url. Escape/outside-click close the open panel via
 * the same pattern as search-context-pills.js's pill popovers, including the shared keymap.js
 * layer stack for Escape.
 *
 * That hidden input starts with no `name` attribute until the viewer has an explicit selection
 * (`TableModel.columnsExplicit`, issue #1283 self-review finding) -- an unnamed input is never
 * submitted/included, which is what keeps a plain resubmit of an untouched page from pinning
 * today's default column set into the URL. The very first time a checkbox is toggled, this file
 * sets that `name` attribute itself (the server re-render that follows then keeps rendering it,
 * since the reload's own `cols` param makes `columnsExplicit` true from then on).
 */
(function () {
    'use strict';
    // A page may load this inside a region htmx re-evaluates on history restore; a second run would
    // stack another body click listener and the toggle would open then immediately close (issue #21).
    if (window.__columnChooserWired) return;
    window.__columnChooserWired = true;

    function closeAllPanels(focusToggle) {
        document.querySelectorAll('[data-column-chooser-panel]').forEach(function (panel) {
            if (panel.classList.contains('hidden')) {
                return;
            }
            panel.classList.add('hidden');
            var chooser = panel.closest('[data-column-chooser]');
            var toggle = chooser && chooser.querySelector('[data-column-chooser-toggle]');
            if (toggle) {
                toggle.setAttribute('aria-expanded', 'false');
                if (focusToggle) {
                    toggle.focus();
                }
            }
        });
        window.keymap?.popLayer('column-chooser');
    }

    function openPanel(chooser) {
        var panel = chooser.querySelector('[data-column-chooser-panel]');
        var toggle = chooser.querySelector('[data-column-chooser-toggle]');
        if (!panel || !toggle) {
            return;
        }
        closeAllPanels(false);
        panel.classList.remove('hidden');
        toggle.setAttribute('aria-expanded', 'true');
        window.keymap?.pushLayer('column-chooser', function () { closeAllPanels(true); });
        var firstFocusable = panel.querySelector('[data-column-chooser-checkbox]:not([disabled])')
            || panel.querySelector('[data-column-chooser-row], button:not([disabled])');
        if (firstFocusable && typeof firstFocusable.focus === 'function') {
            firstFocusable.focus();
        }
    }

    function applyChange(chooser) {
        // Order is the DOM order of the rows (issue #66); only checked rows are written out.
        var checkedKeys = Array.from(chooser.querySelectorAll('[data-column-chooser-checkbox]:checked'))
            .map(function (checkbox) { return checkbox.value; });
        var form = chooser.closest('form') || document;
        var colsInput = form.querySelector('[data-column-chooser-input]');
        if (!colsInput) {
            return;
        }
        colsInput.value = checkedKeys.join(',');
        if (!colsInput.getAttribute('name')) {
            // Prefixed tables (<prefix>_cols) put the name on the input via data-column-chooser-name.
            colsInput.setAttribute('name', colsInput.getAttribute('data-column-chooser-name') || 'cols');
        }
        colsInput.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // Moves a chooser row one step among its siblings, keeps focus on it, and re-submits.
    function moveRow(row, delta) {
        var sibling = delta < 0 ? row.previousElementSibling : row.nextElementSibling;
        if (!sibling || !sibling.hasAttribute('data-column-chooser-row')) {
            return;
        }
        if (delta < 0) {
            row.parentNode.insertBefore(row, sibling);
        } else {
            row.parentNode.insertBefore(sibling, row);
        }
        var chooser = row.closest('[data-column-chooser]');
        var moved = row.querySelector('[data-column-chooser-checkbox]');
        // Moving a hidden column does not change what is shown; only reload when it is checked.
        if (chooser && moved && moved.checked) {
            applyChange(chooser);
        }
        // htmx may swap the table region but the chooser sits in the form; refocus defensively.
        // Scoped to this chooser: a page may hold several (prefixed) tables sharing a column key.
        var live = chooser && chooser.querySelector('[data-column-chooser-row][data-key="' + row.getAttribute('data-key') + '"]');
        if (live) {
            live.focus();
        }
    }

    // Mirrors TableModelBuilder.COLS_DEFAULT: "default columns", sent explicitly on Reset.
    var COLS_DEFAULT = '_default';

    function resetChooser(chooser) {
        var form = chooser.closest('form') || document;
        var colsInput = form.querySelector('[data-column-chooser-input]');
        if (!colsInput || !colsInput.getAttribute('name')) {
            return; // no explicit selection: already the default
        }
        // The chooser sits outside the swapped table region, so put its rows back into default
        // order and ticks here (default-visible first, declared order), then send the explicit
        // default marker and let the page's own change wiring reload the table. Keeping `cols` in
        // the URL (rather than dropping it) matters: a URL with no table params counts as a fresh
        // visit, and ViewPrefsDefaults would redirect a reload straight back onto the saved order.
        var rows = Array.from(chooser.querySelectorAll('[data-column-chooser-row]'));
        function rank(row) {
            return (row.getAttribute('data-default-visible') === 'true' ? 0 : 1) * 100000
                + parseInt(row.getAttribute('data-declared-index') || '0', 10);
        }
        rows.sort(function (a, b) { return rank(a) - rank(b); });
        rows.forEach(function (row) {
            row.parentNode.insertBefore(row, row.parentNode.querySelector('[data-column-chooser-reset]'));
            row.querySelector('[data-column-chooser-checkbox]').checked = row.getAttribute('data-default-visible') === 'true';
        });
        colsInput.value = COLS_DEFAULT;
        colsInput.dispatchEvent(new Event('change', { bubbles: true }));
    }

    // Alt+Up / Alt+Down on a focused row, through the shared keymap (scoped to the open chooser).
    function focusedRow() {
        var active = document.activeElement;
        return active && active.closest ? active.closest('[data-column-chooser-row]') : null;
    }
    ['Up', 'Down'].forEach(function (dir) {
        window.keymap?.register({
            id: 'column-chooser.move-' + dir.toLowerCase(),
            scope: 'table',
            keys: ['Alt+Arrow' + dir],
            label: 'Move focused chooser column ' + dir.toLowerCase(),
            handler: function (event) {
                var row = focusedRow();
                if (!row) {
                    return;
                }
                event.preventDefault();
                moveRow(row, dir === 'Up' ? -1 : 1);
            }
        });
    });

    document.body.addEventListener('click', function (event) {
        var moveBtn = event.target.closest('[data-column-chooser-move]');
        if (moveBtn) {
            var row = moveBtn.closest('[data-column-chooser-row]');
            if (row) {
                moveRow(row, moveBtn.getAttribute('data-column-chooser-move') === 'up' ? -1 : 1);
            }
            return;
        }
        var reset = event.target.closest('[data-column-chooser-reset]');
        if (reset) {
            resetChooser(reset.closest('[data-column-chooser]'));
            closeAllPanels(true);
            return;
        }
        var toggle = event.target.closest('[data-column-chooser-toggle]');
        if (toggle) {
            var chooser = toggle.closest('[data-column-chooser]');
            var panel = chooser && chooser.querySelector('[data-column-chooser-panel]');
            var isOpen = panel && !panel.classList.contains('hidden');
            if (isOpen) {
                closeAllPanels(false);
            } else if (chooser) {
                openPanel(chooser);
            }
            return;
        }

        if (!event.target.closest('[data-column-chooser-panel]')) {
            closeAllPanels(false);
        }
    });

    document.body.addEventListener('change', function (event) {
        var checkbox = event.target.closest('[data-column-chooser-checkbox]');
        if (!checkbox) {
            return;
        }
        var chooser = checkbox.closest('[data-column-chooser]');
        if (chooser) {
            applyChange(chooser);
        }
    });
})();
