// Shared row-expansion behaviour for the ui/table kit (issue #1133). Acts only inside a
// table[data-table-expand="kit"] -- i.e. only a table built with TableModelBuilder.expandable()
// -- so pages with their own bespoke row-expansion (forums, corpora, admin/navigation,
// admin/batch-dashboard) are untouched; collections and contexts moved onto this script in
// issue #1142. Migrating the remaining pages is deliberately out of scope here (follow-up work).
//
// One detail row open per table (accordion). No persisted state (no URL/sessionStorage/
// localStorage) -- state lives only in memory for the current page view, same precedent as
// collections-table.js (#1107). Keyboard shortcuts go through the shared window.keymap
// registry (#1067); this file never adds its own `addEventListener('keydown', ...)`.
(function () {
    var stateByTableId = new Map(); // tableId -> {activeIndex, expandedRowId}

    function getState(table) {
        if (!stateByTableId.has(table.id)) {
            stateByTableId.set(table.id, { activeIndex: -1, expandedRowId: null });
        }
        return stateByTableId.get(table.id);
    }

    function getTables() {
        return Array.from(document.querySelectorAll('table[data-table-expand="kit"]'));
    }

    function getDataRows(table) {
        var prefix = table.id + '-row-';
        return Array.from(table.querySelectorAll('tbody > tr')).filter(function (row) {
            return row.id && row.id.indexOf(prefix) === 0;
        });
    }

    function rowIdFromElement(table, row) {
        var prefix = table.id + '-row-';
        if (!row || !row.id || row.id.indexOf(prefix) !== 0) return null;
        return row.id.slice(prefix.length);
    }

    function getDataRow(table, rowId) {
        return document.getElementById(table.id + '-row-' + rowId);
    }

    function getDetailRow(table, rowId) {
        return document.getElementById(table.id + '-detail-row-' + rowId);
    }

    function getToggleButton(row) {
        return row.querySelector('[data-table-expand-toggle]');
    }

    function getChevron(row) {
        return row.querySelector('.table-expand-chevron');
    }

    // Lazy tables (TableModelBuilder.lazyDetail(), issue #1477) fetch their detail content on
    // every expand rather than rendering it at table-render time -- needed when
    // detailRowFragment reuses fixed-id markup (one answers-section per page, not per row), which
    // is only safe with exactly one row's content in the DOM at a time.
    function isLazy(table) {
        return table.dataset.tableExpandLazy === 'true';
    }

    function getLazyContent(detailRow) {
        return detailRow.querySelector('[data-table-expand-content]');
    }

    function reinitSaytComboboxes(root) {
        if (window.initSaytComboboxes) {
            try {
                window.initSaytComboboxes(root);
            } catch (e) {
                // defensive -- a page without this helper, or one that throws scanning an
                // unrelated subtree, must never break row expansion.
            }
        }
    }

    function focusFirstField(detailRow) {
        var fields = detailRow.querySelectorAll('input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled])');
        if (fields.length > 0) {
            setTimeout(function () { fields[0].focus(); }, 50);
        }
    }

    function hideDetail(table, rowId) {
        var dataRow = getDataRow(table, rowId);
        var detailRow = getDetailRow(table, rowId);
        if (detailRow) {
            detailRow.classList.add('hidden');
            if (isLazy(table)) {
                var content = getLazyContent(detailRow);
                if (content) {
                    // A fast cursor move (e.g. forum-review.js's j/k) can collapse this row
                    // while its table-expand:load fetch is still in flight; without this abort,
                    // htmx still swaps the late response into `content` once it arrives, even
                    // though the row is hidden and its content was already cleared -- two live
                    // copies of a fixed-id detail fragment (self-review, issue #1477).
                    if (window.htmx) window.htmx.trigger(content, 'htmx:abort');
                    content.innerHTML = '';
                }
            }
        }
        if (dataRow) {
            dataRow.dataset.expanded = 'false';
            var btn = getToggleButton(dataRow);
            if (btn) btn.setAttribute('aria-expanded', 'false');
            var chevron = getChevron(dataRow);
            if (chevron) chevron.style.transform = '';
        }
    }

    function expand(table, rowId) {
        var st = getState(table);
        if (st.expandedRowId === rowId) return;

        var prevId = st.expandedRowId;
        if (prevId !== null) {
            hideDetail(table, prevId);
            var prevRow = getDataRow(table, prevId);
            if (prevRow) {
                prevRow.dispatchEvent(new CustomEvent('table:collapse', { bubbles: true, detail: { rowId: prevId } }));
            }
        }

        var dataRow = getDataRow(table, rowId);
        var detailRow = getDetailRow(table, rowId);
        if (!dataRow || !detailRow) return;

        detailRow.classList.remove('hidden');
        dataRow.dataset.expanded = 'true';
        var btn = getToggleButton(dataRow);
        if (btn) btn.setAttribute('aria-expanded', 'true');
        var chevron = getChevron(dataRow);
        if (chevron) chevron.style.transform = 'rotate(90deg)';

        st.expandedRowId = rowId;
        if (window.keymap) {
            window.keymap.pushLayer('table-expand.' + table.id, function () { collapse(table, rowId); });
        }

        detailRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        if (isLazy(table)) {
            var content = getLazyContent(detailRow);
            if (content && window.htmx) window.htmx.trigger(content, 'table-expand:load');
        }
        reinitSaytComboboxes(detailRow);
        dataRow.dispatchEvent(new CustomEvent('table:expand', { bubbles: true, detail: { rowId: rowId } }));
        focusFirstField(detailRow);
    }

    function collapse(table, rowId) {
        var st = getState(table);
        if (st.expandedRowId !== rowId) return;

        hideDetail(table, rowId);
        st.expandedRowId = null;
        if (window.keymap) {
            window.keymap.popLayer('table-expand.' + table.id);
        }

        var dataRow = getDataRow(table, rowId);
        if (dataRow) {
            dataRow.dispatchEvent(new CustomEvent('table:collapse', { bubbles: true, detail: { rowId: rowId } }));
            dataRow.focus();
        }
    }

    function toggle(table, rowId) {
        var st = getState(table);
        if (st.expandedRowId === rowId) {
            collapse(table, rowId);
        } else {
            expand(table, rowId);
        }
    }

    function setActiveIndex(table, row) {
        var st = getState(table);
        var idx = getDataRows(table).indexOf(row);
        if (idx >= 0) st.activeIndex = idx;
    }

    function bindRow(table, row) {
        if (row.dataset.tableExpandBound === 'true') return;
        row.dataset.tableExpandBound = 'true';

        // Keeps activeIndex in sync with whichever row actually has focus, however it got there
        // (Tab, or a page-specific script restoring focus after its own action) -- not just a
        // click or j/k press, both of which already called setActiveIndex explicitly.
        row.addEventListener('focus', function () {
            setActiveIndex(table, row);
        });

        row.addEventListener('click', function (event) {
            if (event.target.closest('a') || event.target.closest('button') ||
                event.target.closest('input') || event.target.closest('select') || event.target.closest('textarea')) {
                return;
            }
            var rowId = rowIdFromElement(table, row);
            if (rowId === null) return;
            setActiveIndex(table, row);
            toggle(table, rowId);
        });
    }

    function bindToggleButton(table, row) {
        var btn = getToggleButton(row);
        if (!btn || btn.dataset.tableExpandBound === 'true') return;
        btn.dataset.tableExpandBound = 'true';

        btn.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            var rowId = rowIdFromElement(table, row);
            if (rowId === null) return;
            setActiveIndex(table, row);
            toggle(table, rowId);
        });
    }

    function bindRows(table) {
        getDataRows(table).forEach(function (row) {
            bindRow(table, row);
            bindToggleButton(table, row);
        });
    }

    function restoreExpandedState(table) {
        var st = getState(table);
        if (st.expandedRowId === null) return;

        var dataRow = getDataRow(table, st.expandedRowId);
        var detailRow = getDetailRow(table, st.expandedRowId);
        if (!dataRow || !detailRow) {
            st.expandedRowId = null;
            return;
        }

        detailRow.classList.remove('hidden');
        dataRow.dataset.expanded = 'true';
        var btn = getToggleButton(dataRow);
        if (btn) btn.setAttribute('aria-expanded', 'true');
        var chevron = getChevron(dataRow);
        if (chevron) chevron.style.transform = 'rotate(90deg)';

        // The swap that triggered this restore re-rendered the table from scratch, so the
        // placeholder's own content div is freshly empty regardless of what the prior instance
        // held -- re-fetch rather than leaving it blank.
        if (isLazy(table)) {
            var content = getLazyContent(detailRow);
            if (content && window.htmx) window.htmx.trigger(content, 'table-expand:load');
        }
    }

    function bindAllTables() {
        getTables().forEach(function (table) {
            bindRows(table);
            restoreExpandedState(table);
        });
    }

    // Resolves which table a keyboard shortcut should act on: the table containing the
    // currently focused element, or (with no ambiguity) the page's one expandable table.
    // A page with more than one and no row focused is out of scope for this resolver --
    // every page #1133 touches (search-list, the /admin/ui-kit demo) has at most one.
    function currentTable(tables) {
        if (tables.length === 0) return null;
        var active = document.activeElement;
        var closestTable = active && active.closest ? active.closest('table[data-table-expand="kit"]') : null;
        if (closestTable) return closestTable;
        return tables.length === 1 ? tables[0] : null;
    }

    function isTypingTarget(target) {
        if (!target) return false;
        var tag = (target.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || tag === 'select' || !!target.isContentEditable;
    }

    function focusedDataRow(table) {
        var active = document.activeElement;
        return active && rowIdFromElement(table, active) !== null ? active : null;
    }

    function moveCursor(table, delta) {
        var st = getState(table);
        var rows = getDataRows(table);
        if (rows.length === 0) return;
        var next = st.activeIndex + delta;
        if (next < 0) next = 0;
        if (next > rows.length - 1) next = rows.length - 1;
        st.activeIndex = next;
        rows[next].focus();
    }

    if (window.htmx) {
        window.htmx.onLoad(function (el) {
            bindAllTables();
            reinitSaytComboboxes(el);
        });
    } else {
        document.addEventListener('DOMContentLoaded', bindAllTables);
    }

    // Minimal public hook (issue #1477): lets a page-specific script (e.g. forum-review.js) drive
    // expand/collapse programmatically -- for cursor-follow, where j/k should expand the newly
    // focused row without going through the click/toggle path this file already owns.
    // activeRow exposes the same activeIndex this file's own 'table-expand.toggle' handler reads
    // below, so a page overriding that binding (forum-review.js's legacyToggle) can fall back to
    // the exact original row-resolution instead of a document.activeElement guess that misses
    // whenever the cursor is on a row the browser hasn't literally focused.
    window.tableExpand = {
        expand: expand,
        collapse: collapse,
        activeRow: function (table) {
            var st = getState(table);
            var rows = getDataRows(table);
            return (st.activeIndex >= 0 && st.activeIndex < rows.length) ? rows[st.activeIndex] : null;
        }
    };

    if (!window.keymap) return;

    window.keymap.register({
        id: 'table-expand.cursor-down',
        scope: 'table',
        keys: ['ArrowDown', 'j'],
        label: 'Move row cursor down',
        handler: function (event) {
            // ArrowDown isn't a single-character sequence, so keymap's own typing-target
            // guard doesn't cover it (only 'j' gets that for free) -- guard it here too, or
            // this would steal the arrow key from a textarea/select inside an open detail row.
            if (isTypingTarget(event.target)) return;
            var table = currentTable(getTables());
            if (!table) return;
            event.preventDefault();
            moveCursor(table, 1);
        }
    });

    window.keymap.register({
        id: 'table-expand.cursor-up',
        scope: 'table',
        keys: ['ArrowUp', 'k'],
        label: 'Move row cursor up',
        handler: function (event) {
            if (isTypingTarget(event.target)) return;
            var table = currentTable(getTables());
            if (!table) return;
            event.preventDefault();
            moveCursor(table, -1);
        }
    });

    window.keymap.register({
        id: 'table-expand.open',
        scope: 'table',
        keys: ['Enter'],
        label: 'Open the focused row\'s primary link',
        handler: function (event) {
            var table = currentTable(getTables());
            if (!table) return;
            var row = focusedDataRow(table);
            if (!row) return;
            var link = row.querySelector('a[href]');
            if (!link) return;
            event.preventDefault();
            link.click();
        }
    });

    window.keymap.register({
        id: 'table-expand.toggle',
        scope: 'table',
        keys: ['e', 'F2'],
        label: 'Expand/collapse the current row',
        handler: function (event) {
            var table = currentTable(getTables());
            if (!table) return;
            var st = getState(table);
            event.preventDefault();
            if (st.expandedRowId !== null) {
                collapse(table, st.expandedRowId);
                return;
            }
            var rows = getDataRows(table);
            if (st.activeIndex >= 0 && st.activeIndex < rows.length) {
                var rowId = rowIdFromElement(table, rows[st.activeIndex]);
                if (rowId !== null) toggle(table, rowId);
            }
        }
    });
})();
