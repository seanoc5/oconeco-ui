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
    }

    function applyChange(chooser) {
        var checkedKeys = Array.from(chooser.querySelectorAll('[data-column-chooser-checkbox]:checked'))
            .map(function (checkbox) { return checkbox.value; });
        var form = chooser.closest('form') || document;
        var colsInput = form.querySelector('[data-column-chooser-input]');
        if (!colsInput) {
            return;
        }
        colsInput.value = checkedKeys.join(',');
        colsInput.setAttribute('name', 'cols');
        colsInput.dispatchEvent(new Event('change', { bubbles: true }));
    }

    document.body.addEventListener('click', function (event) {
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
