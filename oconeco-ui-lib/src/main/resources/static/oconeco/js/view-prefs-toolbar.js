/**
 * view-prefs-toolbar.js -- wires every oconeco/view-prefs-toolbar :: toolbar(...) instance
 * on the page (issue #1114, epic #1091 stage 2) and keeps a filter panel's `filtersOpen`-style
 * hidden input in sync with the panel's own native open/closed state. See that fragment's
 * comment for the DOM contract (`data-view-prefs-toolbar`, `data-view-prefs-filter-panel`,
 * `data-view-prefs-filter-panel-input`) this file reads.
 *
 * Save/Reset always read the *live* DOM, never a server-rendered snapshot, so they stay correct
 * even after an HTMX swap changed the form's own fields without a full page reload.
 *
 * Save also reads the column chooser's own hidden `cols` input (data-column-chooser-input,
 * issue #1283), if the page has one AND the viewer has an explicit selection -- that input only
 * carries a `name` attribute once `TableModel.columnsExplicit` is true (set server-side, or by
 * column-chooser.js on the viewer's first toggle), which is what Save checks instead of just the
 * input's existence: without that check, Save would capture *today's* full default column list
 * on every save (even one done only to keep a sort/page-size change), silently hiding any column
 * added to the page later for every user who ever hit Save (issue #1283 self-review finding).
 * An explicit but empty value becomes `[]` ("hide every optional column"), never `null` ("no
 * preference"), so saving with every column unchecked actually sticks. Reset clears it back to
 * `null` like every other field.
 */
(function () {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocViewPrefsToolbarLoaded) return;
    window.__ocViewPrefsToolbarLoaded = true;

    // Mirrors TableModelBuilder.COLS_DEFAULT: column-chooser.js's Reset leaves this marker in the cols input.
    // It means "default columns", so Save sends null (clear the saved columns), never a list containing it.
    var COLS_DEFAULT = '_default';

    function csrfHeaders() {
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        var headers = { 'Content-Type': 'application/json' };
        if (tokenEl && headerEl) {
            headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        }
        return headers;
    }

    function currentView(toolbar) {
        var form = toolbar.closest('[data-view-prefs-source]') || toolbar.closest('form');
        if (!form) {
            return { pageSize: null, sortBy: null, sortDir: null, filterPanelOpen: null };
        }
        var sizeEl = form.querySelector('[name="size"]');
        var sortEl = form.querySelector('[name="sort"]');
        var panel = form.querySelector('[data-view-prefs-filter-panel]');
        var colsEl = form.querySelector('[data-column-chooser-input]');
        // issue #1284: the searchEngineChips fragment, when present, renders this hidden input
        // with the comma-joined keys currently selected (baked in at render time, since chips are
        // navigation links, not live-toggling checkboxes) -- absent entirely on a table that never
        // opted into search-engine chips at all, same as sizeEl/sortEl being absent on a page with
        // no TableModel at all.
        var enginesEl = form.querySelector('[name="engines"]');
        var sortParts = sortEl && sortEl.value ? sortEl.value.split(',') : [];
        return {
            pageSize: sizeEl && sizeEl.value ? parseInt(sizeEl.value, 10) : null,
            sortBy: sortParts[0] || null,
            sortDir: sortParts[1] || null,
            filterPanelOpen: panel ? !!panel.open : null,
            columns: (colsEl && colsEl.name && colsEl.value !== COLS_DEFAULT) ? colsEl.value.split(',').filter(function (key) { return key !== ''; }) : null,
            searchEngines: enginesEl ? (enginesEl.value ? enginesEl.value.split(',').filter(Boolean) : []) : null
        };
    }

    function showStatus(toolbar, text) {
        var status = toolbar.querySelector('[data-view-prefs-status]');
        if (!status) {
            return;
        }
        status.textContent = text;
        status.classList.remove('hidden');
        window.clearTimeout(status._viewPrefsHideTimer);
        status._viewPrefsHideTimer = window.setTimeout(function () {
            status.classList.add('hidden');
        }, 2000);
    }

    function save(toolbar, body) {
        var viewKey = toolbar.getAttribute('data-view-key');
        fetch('/view-prefs/' + encodeURIComponent(viewKey), {
            method: 'POST',
            headers: csrfHeaders(),
            keepalive: true, // a page-size change from the pager saves, then navigates away at once
            body: JSON.stringify(body)
        }).then(function (response) {
            if (response.ok) {
                showStatus(toolbar, 'saved ✓');
            } else {
                showStatus(toolbar, 'could not save');
                console.error('view-prefs-toolbar: save failed with status', response.status);
            }
        }).catch(function (error) {
            showStatus(toolbar, 'could not save');
            console.error('view-prefs-toolbar: save failed', error);
        });
    }

    document.addEventListener('click', function (event) {
        var button = event.target.closest('[data-view-prefs-action]');
        if (!button) {
            return;
        }
        var toolbar = button.closest('[data-view-prefs-toolbar]');
        if (!toolbar) {
            return;
        }
        var action = button.getAttribute('data-view-prefs-action');
        if (action === 'save') {
            save(toolbar, currentView(toolbar));
        } else if (action === 'reset') {
            save(toolbar, { pageSize: null, sortBy: null, sortDir: null, filterPanelOpen: null, columns: null, searchEngines: null });
        }
    });

    // Page-size select in the pager (issue #193, table-expand.js): saves the same view pref the Save button
    // does (the whole view as currently shown, with the new size), and syncs the form's size field so a
    // later Save agrees. The toolbar is the one sharing a form with the pager's table, else the page's only one when it has a single table (never another table's toolbar).
    document.addEventListener('oconeco:page-size-change', function (event) {
        var size = parseInt(event.detail && event.detail.size, 10);
        var source = event.detail && event.detail.source;
        if (!(size > 0)) {
            return;
        }
        var toolbars = Array.from(document.querySelectorAll('[data-view-prefs-toolbar]'));
        var toolbar = toolbars.filter(function (candidate) {
            var form = candidate.closest('[data-view-prefs-source]') || candidate.closest('form');
            return form && source && form.contains(source);
        })[0] || (toolbars.length === 1 && document.querySelectorAll('[data-table-wrap]').length <= 1 ? toolbars[0] : null);
        if (!toolbar) {
            return;
        }
        var form = toolbar.closest('[data-view-prefs-source]') || toolbar.closest('form');
        var sizeEl = form && form.querySelector('[name="size"]');
        if (sizeEl) {
            sizeEl.value = String(size);
        }
        var view = currentView(toolbar);
        view.pageSize = size;
        save(toolbar, view);
    });

    // Bound panels are remembered here, never in an attribute: htmx's history cache stores the page as HTML, so an
    // attribute comes back on a NEW element with no listener (oconeco-ui#335). The attribute is only a visible marker.
    var boundPanels = new WeakSet();

    function bindFilterPanel(panel) {
        if (boundPanels.has(panel)) {
            return;
        }
        boundPanels.add(panel);
        panel.setAttribute('data-view-prefs-panel-bound', '');
        panel.addEventListener('toggle', function () {
            var form = panel.closest('form');
            var input = form && form.querySelector('[data-view-prefs-filter-panel-input]');
            if (input) {
                input.value = panel.open ? 'true' : 'false';
            }
        });
    }

    function bindFilterPanels(root) {
        if (root.matches && root.matches('[data-view-prefs-filter-panel]')) {
            bindFilterPanel(root);
        }
        if (root.querySelectorAll) {
            root.querySelectorAll('[data-view-prefs-filter-panel]').forEach(bindFilterPanel);
        }
    }

    bindFilterPanels(document);
    // A filter panel swapped in later (UI-TPL-07, oconeco-ui#335): a repeated script run returns at the guard,
    // so bind new panels from htmx's load event; a panel already bound is skipped.
    document.addEventListener('htmx:load', function (event) {
        bindFilterPanels((event.detail && event.detail.elt) || document);
    });
})();
