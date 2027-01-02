// Tree-table behaviour for oconeco/table (issue #106; UI policy §5 "Tree tables"). Acts inside any
// table[data-table-tree] (TableModelBuilder.tree()): every data row is a tr[aria-level], a parent
// also carries aria-expanded="true|false", and a row under a collapsed ancestor renders with class
// `hidden` (the server decides the first render; this file only changes it).
//   - click the ▸/▾ toggle ([data-tree-toggle]) to collapse/expand a subtree;
//   - ArrowLeft/ArrowRight on a focused row (ARIA treegrid): Right opens a closed parent, else
//     moves to its first child; Left closes an open parent, else moves to its parent row.
// Issue #501: a tree table may have detail rows (expandable()). Each row's detail <tr> has no
// aria-level, so the row walking here never sees it; it is shown only while its row is shown and
// open, so collapsing a branch hides its descendants' open details and reopening shows them again.
// Collapsing hides every descendant, client side, no request. Expanding shows the children, but a
// child that was itself collapsed keeps its own subtree hidden. Nothing is persisted. The click
// handler is delegated on document, so it survives htmx swaps and history restores with no
// per-row binding. Keys go through the shared window.keymap registry; this file adds no keydown
// listener of its own. Fires a bubbling `table:tree-toggle` event ({rowId, expanded}) on the row.
(function () {
    // fand-app loads scripts inside <main>, which htmx re-evaluates on history restore: bow out
    // on a second run rather than stacking another click listener (same guard as table-expand.js).
    if (window.__ocoTableTreeLoaded) return;
    window.__ocoTableTreeLoaded = true;

    function level(tr) { return parseInt(tr.getAttribute('aria-level'), 10) || 1; }
    function isParent(tr) { return tr.hasAttribute('aria-expanded'); }
    function isOpen(tr) { return tr.getAttribute('aria-expanded') === 'true'; }
    function treeRows(table) { return Array.from(table.querySelectorAll('tbody > tr[aria-level]')); }

    function rowIdOf(table, tr) {
        var prefix = table.id + '-row-';
        return tr.id && tr.id.indexOf(prefix) === 0 ? tr.id.slice(prefix.length) : null;
    }

    function paint(tr, open) {
        tr.setAttribute('aria-expanded', open ? 'true' : 'false');
        var glyph = tr.querySelector('[data-tree-glyph]');
        if (glyph) glyph.textContent = open ? '▾' : '▸';
        var btn = tr.querySelector('[data-tree-toggle]');
        if (btn) {
            var label = tr.querySelector('[data-row-label]');
            btn.setAttribute('aria-label', (open ? 'Collapse ' : 'Expand ') + (label ? label.textContent.trim() : ''));
        }
    }

    // Issue #501: a row's detail <tr> (tr[data-detail], the next sibling, no aria-level) follows its
    // data row: on screen only while the row is shown AND open (data-expanded, table-expand.js).
    // Collapsing a branch hides the open details of its descendants without closing them, so
    // nothing reloads and reopening the branch shows them again.
    function syncDetail(tr) {
        var detail = tr.nextElementSibling;
        if (!detail || !detail.hasAttribute('data-detail')) return;
        detail.classList.toggle('hidden', tr.classList.contains('hidden') || tr.dataset.expanded !== 'true');
    }

    function setHidden(row, hide) {
        row.classList.toggle('hidden', hide);
        syncDetail(row);
    }

    // Shows or hides tr's descendants to match tr's own (already updated) state: hiding takes all
    // of them; showing takes a descendant only when every ancestor between it and tr is open.
    function applyToDescendants(rows, i, open) {
        var base = level(rows[i]);
        var closedAt = null; // level of the nearest collapsed ancestor below tr whose subtree stays hidden
        for (var j = i + 1; j < rows.length && level(rows[j]) > base; j++) {
            var row = rows[j];
            var lvl = level(row);
            if (!open) { setHidden(row, true); continue; }
            if (closedAt !== null && lvl > closedAt) { setHidden(row, true); continue; }
            closedAt = null;
            setHidden(row, false);
            if (isParent(row) && !isOpen(row)) closedAt = lvl;
        }
    }

    function setOpen(table, tr, open) {
        if (!isParent(tr) || isOpen(tr) === open) return;
        var rows = treeRows(table);
        var i = rows.indexOf(tr);
        if (i < 0) return;
        paint(tr, open);
        applyToDescendants(rows, i, open);
        tr.dispatchEvent(new CustomEvent('table:tree-toggle', { bubbles: true, detail: { rowId: rowIdOf(table, tr), expanded: open } }));
    }

    document.addEventListener('click', function (event) {
        var btn = event.target.closest ? event.target.closest('[data-tree-toggle]') : null;
        if (!btn) return;
        var tr = btn.closest('tr[aria-level]');
        var table = btn.closest('table[data-table-tree]');
        if (!tr || !table) return;
        event.preventDefault();
        setOpen(table, tr, !isOpen(tr));
        tr.focus();
    });

    function focusedTreeRow(event) {
        var active = document.activeElement;
        var tr = active && active.closest ? active.closest('table[data-table-tree] tbody > tr[aria-level]') : null;
        if (!tr) return null;
        if (window.keymap.isTypingTarget(event.target) || window.keymap.keepsArrowKeys(event.target)) return null;
        return tr;
    }

    function firstChild(rows, tr) {
        var i = rows.indexOf(tr);
        var next = rows[i + 1];
        return next && level(next) === level(tr) + 1 && !next.classList.contains('hidden') ? next : null;
    }

    function parentRow(table, tr) {
        var id = tr.getAttribute('data-tree-parent');
        return id === null ? null : document.getElementById(table.id + '-row-' + id);
    }

    // Issue #501: table-expand.js asks for a row to be shown (an open detail with unsaved input is
    // blocking, and its row sits under a collapsed branch). Open the branches above it, outermost
    // first, so each opening only unhides what the ones above it already allow.
    document.addEventListener('table:reveal-row', function (event) {
        var tr = event.target.closest ? event.target.closest('tr[aria-level]') : null;
        var table = tr ? tr.closest('table[data-table-tree]') : null;
        if (!table) return;
        var chain = [];
        for (var p = parentRow(table, tr); p; p = parentRow(table, p)) chain.unshift(p);
        chain.forEach(function (anc) { setOpen(table, anc, true); });
    });

    if (!window.keymap) return;

    window.keymap.register({
        id: 'table-tree.expand',
        scope: 'table',
        keys: ['ArrowRight'],
        label: 'Expand the focused tree row (or move to its first child)',
        handler: function (event) {
            var tr = focusedTreeRow(event);
            if (!tr || !isParent(tr)) return;
            var table = tr.closest('table[data-table-tree]');
            event.preventDefault();
            if (!isOpen(tr)) { setOpen(table, tr, true); return; }
            var child = firstChild(treeRows(table), tr);
            if (child) child.focus();
        }
    });

    window.keymap.register({
        id: 'table-tree.collapse',
        scope: 'table',
        keys: ['ArrowLeft'],
        label: 'Collapse the focused tree row (or move to its parent)',
        handler: function (event) {
            var tr = focusedTreeRow(event);
            if (!tr) return;
            var table = tr.closest('table[data-table-tree]');
            if (isParent(tr) && isOpen(tr)) {
                event.preventDefault();
                setOpen(table, tr, false);
                return;
            }
            var parent = parentRow(table, tr);
            if (parent) {
                event.preventDefault();
                parent.focus();
            }
        }
    });
})();
