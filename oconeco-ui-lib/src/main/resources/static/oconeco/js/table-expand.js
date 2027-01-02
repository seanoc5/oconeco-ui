// Shared row-expansion behaviour for the ui/table kit (issue #1133; UI policy §5 "Click anywhere
// else expands the row"). Acts inside any table[data-table-expand], whose value says what a row
// click does (TableModel.expandMode):
//   kit    -- TableModelBuilder.expandable(): opens the row's detail <tr> (and un-clips its cells);
//   inline -- every other one-line oconeco/table: the row itself expands, each cell showing up to
//             five lines (CSS keyed on the row's data-expanded="true"); no detail <tr>;
//   panel  -- TableModelBuilder.detailsPanel(target): loads the row's data-panel-href into the
//             table's data-details-panel-target instead of expanding;
//   none   -- a tree table with no details (issue #501): rows take the j/k cursor, a click does
//             nothing and draws no cue. A tree WITH expandable() is `kit`; Enter on a focused row
//             of that table opens its detail (the primary link stays on `o` and on the label).
// A click on a link, button, field or label never expands; neither does a click that ends a text
// selection. An expanded row shows its full text (oconeco-ui#181: no "Show all" overlay any more); a
// cell taller than about half its panel scrolls inside itself (--oc-row-max, set on expand). Key o
// opens the row's detail link. A one-line row with nothing cut off has nothing to expand, so it
// draws no expand cue and a click on it does nothing (data-expandable="false", refreshExpandable).
// Pages with their own bespoke row-expansion and no oconeco/table are untouched.
//
// One detail row open per table (accordion). No persisted state (no URL/sessionStorage/
// localStorage) -- state lives only in memory for the current page view, same precedent as
// collections-table.js (#1107). Keyboard shortcuts go through the shared window.keymap
// registry (#1067); this file never adds a raw keydown listener of its own.
(function () {
    // fand-app loads this script inside <main>, which htmx swaps (and re-evaluates) on every history
    // restore. A second run would stack another htmx.onLoad / htmx:historyRestore listener, each
    // closing over its own row state. The first run keeps working across swaps, so later runs bow out.
    if (window.__ocoTableExpandLoaded) return;
    window.__ocoTableExpandLoaded = true;

    var stateByTableId = new Map(); // tableId -> {activeIndex, expandedRowId, selectedRowId}

    function getState(table) {
        if (!stateByTableId.has(table.id)) {
            stateByTableId.set(table.id, { activeIndex: -1, expandedRowId: null, selectedRowId: null });
        }
        return stateByTableId.get(table.id);
    }

    function getTables() {
        return Array.from(document.querySelectorAll('table[data-table-expand]'));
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

    function mode(table) {
        return table.dataset.tableExpand;
    }

    // A detail <tr> is required to expand a kit row; an inline row expands in place.
    function canExpand(table, detailRow) {
        return !!detailRow || mode(table) === 'inline';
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

    // Guards the lazy-detail fetch against bindAllTables()'s own global htmx.onLoad replay below
    // (issue #1615): that replay re-runs restoreExpandedState() after *every* htmx swap anywhere
    // on the page, including the swap this very fetch's own response just produced, and each of
    // those re-triggers used to re-fire 'table-expand:load' unconditionally -- an infinite
    // fetch-swap-reload loop (visible as the detail panel continuously flickering/resizing). The
    // flag makes the trigger idempotent per load; hideDetail() clears it so a later re-expand
    // still refetches.
    function triggerLazyLoad(content) {
        if (!content || !window.htmx || content.dataset.tableExpandLoaded === 'true') return;
        content.dataset.tableExpandLoaded = 'true';
        // A failed fetch (network error or non-2xx) never swaps, so nothing clears the flag
        // above on its own -- the panel would stay stuck on its spinner forever, since every
        // later page-wide htmx load now skips it as "already loaded" (self-review, issue #1615).
        // htmx:afterRequest fires exactly once per request on both success and failure
        // (detail.successful), so one self-removing listener both clears the flag on failure
        // and cleans itself up on success -- no listener pair left behind across repeated
        // expand/collapse cycles on the same row (self-review round 2 caught the earlier
        // two-listener version leaking one unremoved pair per successful load).
        function onSettled(event) {
            if (!event.detail.successful) delete content.dataset.tableExpandLoaded;
            content.removeEventListener('htmx:afterRequest', onSettled);
        }
        content.addEventListener('htmx:afterRequest', onSettled);
        window.htmx.trigger(content, 'table-expand:load');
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

    var NON_DIRTY_INPUT_TYPES = new Set(['button', 'submit', 'reset', 'image']);
    var contentEditableInitials = typeof WeakMap === 'function' ? new WeakMap() : null;
    // Hidden inputs' .value mutates their value content attribute (.defaultValue) per the HTML
    // spec, so snapshot their initial value when a row loads/expands instead of comparing against
    // defaultValue.
    var hiddenInitials = typeof WeakMap === 'function' ? new WeakMap() : null;
    // Tracks controls the user actually edited via input/change or picker events (sayt:select,
    // sayt:clear) so fields populated programmatically by JS after a lazy load (e.g. date pickers,
    // reinitSaytComboboxes, setValue) do not falsely lock Esc.
    var touchedControls = typeof WeakSet === 'function' ? new WeakSet() : null;

    function recordHiddenInitials(root) {
        if (!hiddenInitials || !root) return;
        if (root.matches && root.matches('input[type="hidden"]')) {
            if (!hiddenInitials.has(root)) hiddenInitials.set(root, root.value);
        }
        if (root.querySelectorAll) {
            root.querySelectorAll('input[type="hidden"]').forEach(function (el) {
                if (!hiddenInitials.has(el)) hiddenInitials.set(el, el.value);
            });
        }
    }

    // Snapshot hidden-input initial values synchronously on htmx:afterSwap (before the settle
    // delay and htmx.onLoad) so fast edits right after a lazy load compare against the server
    // value rather than the post-edit value.
    document.addEventListener('htmx:afterSwap', function (event) {
        var target = (event.detail && event.detail.target) || event.target;
        if (!target) return;
        if (target.closest && target.closest('table[data-table-expand]')) {
            recordHiddenInitials(target);
        } else if (target.querySelectorAll) {
            target.querySelectorAll('table[data-table-expand]').forEach(recordHiddenInitials);
        }
    });

    function contentEditableHost(el) {
        if (!el || !el.isContentEditable) return null;
        var host = el;
        while (host.parentElement && host.parentElement.isContentEditable) {
            host = host.parentElement;
        }
        return host;
    }

    function recordContentEditableInitial(el) {
        var host = contentEditableHost(el);
        if (!contentEditableInitials || !host) return;
        if (!contentEditableInitials.has(host)) {
            contentEditableInitials.set(host, host.textContent);
        }
    }

    document.addEventListener('focusin', function (event) {
        var target = event.target;
        if (target && target.isContentEditable && target.closest && target.closest('table[data-table-expand]')) {
            recordContentEditableInitial(target);
        }
    });

    function markControlTouched(event) {
        if (!touchedControls) return;
        var target = event.target;
        if (!target || !target.closest || !target.closest('table[data-table-expand]')) return;
        var tag = (target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') {
            touchedControls.add(target);
        } else if (target.isContentEditable) {
            var host = contentEditableHost(target);
            if (host) touchedControls.add(host);
        }
    }
    // Custom picker widgets such as CorpusMinder's sayt-combobox mutate their hidden and display
    // inputs without firing input/change, dispatching bubbling sayt:select / sayt:clear on the
    // combobox container instead. initSaytComboboxes() and setValue() never dispatch these events,
    // so untouched rows stay clean. Other custom widgets that set .value programmatically must
    // dispatch a bubbling change event on the control or set data-dirty="true".
    function markPickerTouched(event) {
        if (!touchedControls) return;
        var target = event.target;
        if (!target || !target.closest || !target.closest('table[data-table-expand]')) return;
        var tag = (target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') {
            touchedControls.add(target);
        } else if (target.querySelectorAll) {
            target.querySelectorAll('input, textarea, select').forEach(function (el) {
                touchedControls.add(el);
            });
        }
    }
    document.addEventListener('input', markControlTouched);
    document.addEventListener('change', markControlTouched);
    document.addEventListener('sayt:select', markPickerTouched);
    document.addEventListener('sayt:clear', markPickerTouched);
    // A native form reset restores text fields, checkboxes and selects to their defaults but never
    // a hidden input (its value IS its default). So, for a form inside an expandable table only,
    // put hidden inputs back to the baseline recorded when the row loaded, then forget the touched
    // flags: the row is genuinely clean again, and a changed picker id can no longer slip past the
    // Escape guard (issue #356). Forms outside such tables behave as in the browser. A control inside
    // the form that belongs to another form (form="...") is left alone, except a picker's display box
    // whose hidden id was restored here (same .sayt-combobox): the browser skips it, and leaving it
    // would show one choice beside another's id. It goes back to its default (the saved text after a save).
    document.addEventListener('reset', function (event) {
        var form = event.target;
        if (!touchedControls || !form || !form.querySelectorAll || !form.closest) return;
        if (event.defaultPrevented) return;
        if (!form.closest('table[data-table-expand]')) return;
        var restoredPickers = new Set();
        var controls = form.querySelectorAll('input, textarea, select');
        controls.forEach(function (el) {
            if (el.type === 'hidden' && el.form === form && hiddenInitials && hiddenInitials.has(el)) {
                el.value = hiddenInitials.get(el);
                var box = el.closest('.sayt-combobox');
                if (box) restoredPickers.add(box);
            }
        });
        controls.forEach(function (el) {
            if (el.form === form) {
                touchedControls.delete(el);
            } else if (el.type !== 'hidden' && restoredPickers.has(el.closest('.sayt-combobox'))) {
                restoreDefault(el);
                touchedControls.delete(el);
            }
        });
    });

    function restoreDefault(el) {
        var type = (el.type || '').toLowerCase();
        if (type === 'checkbox' || type === 'radio') {
            el.checked = el.defaultChecked;
        } else if (el.tagName.toLowerCase() === 'select') {
            Array.prototype.forEach.call(el.options, function (o) { o.selected = o.defaultSelected; });
        } else if (type !== 'file' && type !== 'submit' && type !== 'button' && type !== 'image' && type !== 'reset') {
            el.value = el.defaultValue;
        }
    }

    // "This row is saved" signal for saves that leave the form in place (hx-swap="none", fetch;
    // issue #356): dispatch a bubbling `table-expand:saved` on the form, the detail row, the data row
    // or any element in them. Pass `detail.snapshot`, taken with `tableExpand.snapshot(form)` in
    // htmx:beforeRequest: a Map from each enabled control to its state when the request was sent.
    // Keyed by element, so repeated names, several forms in one row and checkbox/hidden pairs cannot
    // mix. Each control in the snapshot takes its own snapshot state as its baseline and is clean only
    // if it still equals it (text typed during the save stays edited). Controls not in the snapshot
    // keep baseline and edited mark. No visible value, tick or selection ever changes.
    // Without a snapshot: text, checkbox and select compare to their native defaults, hidden inputs
    // and contenteditables take their current state (unsafe if the user can keep editing).
    function savedScope(table, target) {
        var row = target.closest('tr');
        if (!row) return target;
        var rowId = rowIdFromElement(table, row);
        if (rowId !== null) return getDetailRow(table, rowId) || row;
        return row;
    }

    // Map element -> state for every enabled control in `form` (named or not) plus its contenteditables.
    // State: string (text, hidden, textarea, contenteditable), boolean (checkbox, radio) or an array
    // of the selected options (select). Disabled (also via a disabled fieldset), buttons and file
    // inputs are left out, as in a submit.
    function snapshot(form) {
        var out = new Map();
        // A control owned by another form was not saved with this one, so it stays out; the
        // exception is a picker's display box beside a hidden input this form owns. (`form` may also be
        // a plain container element: its controls have no form owner and all count as its own.)
        var owns = function (el) { return !el.form || el.form === form; };
        var ownedPickers = new Set();
        form.querySelectorAll('input[type="hidden"]').forEach(function (el) {
            var box = owns(el) ? el.closest('.sayt-combobox') : null;
            if (box) ownedPickers.add(box);
        });
        form.querySelectorAll('input, textarea, select').forEach(function (el) {
            if (el.matches(':disabled')) return;
            if (!owns(el) && !ownedPickers.has(el.closest('.sayt-combobox'))) return;
            var type = (el.type || '').toLowerCase();
            if (type === 'file' || type === 'submit' || type === 'button' || type === 'image' || type === 'reset') return;
            if (type === 'checkbox' || type === 'radio') out.set(el, el.checked);
            else if (el.tagName.toLowerCase() === 'select') out.set(el, Array.prototype.slice.call(el.selectedOptions));
            else out.set(el, el.value);
        });
        form.querySelectorAll('[contenteditable]').forEach(function (el) {
            if (contentEditableHost(el) === el) out.set(el, el.textContent);
        });
        return out;
    }

    function applySnapshot(scope, snap) {
        // Setting a default can move an untouched control's current state, so put it back after.
        var restore = [];
        var judge = [];
        snap.forEach(function (state, el) {
            if (!scope.contains(el)) return;
            var type = (el.type || '').toLowerCase();
            if (el.isContentEditable && el.tagName.toLowerCase() !== 'input' && el.tagName.toLowerCase() !== 'textarea') {
                if (contentEditableInitials) contentEditableInitials.set(el, state);
                judge.push(function () { return el.textContent === state; });
            } else if (type === 'checkbox' || type === 'radio') {
                var checked = el.checked;
                restore.push(function () { if (el.checked !== checked) el.checked = checked; });
                el.defaultChecked = state;
                judge.push(function () { return el.checked === state; });
            } else if (el.tagName.toLowerCase() === 'select') {
                Array.prototype.forEach.call(el.options, function (o) {
                    var sel = o.selected;
                    restore.push(function () { if (o.selected !== sel) o.selected = sel; });
                    o.defaultSelected = state.indexOf(o) >= 0;
                });
                judge.push(function () {
                    return Array.prototype.every.call(el.options, function (o) { return o.selected === (state.indexOf(o) >= 0); });
                });
            } else if (type === 'hidden') {
                if (hiddenInitials) hiddenInitials.set(el, state);
                judge.push(function () { return el.value === state; });
            } else {
                var cur = el.value;
                restore.push(function () { if (el.value !== cur) el.value = cur; });
                el.defaultValue = state;
                judge.push(function () { return el.value === state; });
            }
        });
        restore.forEach(function (fn) { fn(); });
        var els = Array.from(snap.keys()).filter(function (el) { return scope.contains(el); });
        els.forEach(function (el, i) {
            if (judge[i]() && touchedControls) touchedControls.delete(el);
        });
    }

    document.addEventListener('table-expand:saved', function (event) {
        var target = event.target;
        if (!target || !target.closest) return;
        var table = target.closest('table[data-table-expand]');
        if (!table) return;
        var scope = savedScope(table, target);
        if (!scope.querySelectorAll) return;
        var snap = event.detail && event.detail.snapshot;
        if (snap instanceof Map) {
            applySnapshot(scope, snap);
            return;
        }
        scope.querySelectorAll('input[type="hidden"]').forEach(function (el) {
            if (hiddenInitials) hiddenInitials.set(el, el.value);
            if (touchedControls) touchedControls.delete(el);
            // Keep a picker's display box matched to its new baseline id, so a later reset
            // cannot show the old label beside the new id.
            var box = el.closest('.sayt-combobox');
            if (box) box.querySelectorAll('.sayt-display').forEach(function (d) { d.defaultValue = d.value; });
        });
        scope.querySelectorAll('[contenteditable]').forEach(function (el) {
            var host = contentEditableHost(el);
            if (!host) return;
            if (contentEditableInitials) contentEditableInitials.set(host, host.textContent);
            if (touchedControls) touchedControls.delete(host);
        });
    });

    function isSelectDirty(select) {
        var opts = select.options;
        if (!opts || opts.length === 0) return false;
        var hasDefault = false;
        for (var i = 0; i < opts.length; i++) {
            if (opts[i].defaultSelected) {
                hasDefault = true;
                break;
            }
        }
        if (hasDefault || select.multiple) {
            for (var j = 0; j < opts.length; j++) {
                if (opts[j].selected !== opts[j].defaultSelected) return true;
            }
            return false;
        }
        var firstEnabled = -1;
        for (var k = 0; k < opts.length; k++) {
            if (!opts[k].disabled) {
                firstEnabled = k;
                break;
            }
        }
        return firstEnabled >= 0 && select.selectedIndex !== firstEnabled;
    }

    // Detects unsaved/dirty user input inside an expanded detail row so Esc/F2/e never silently
    // collapse and wipe lazy row innerHTML (oconeco-ui#331).
    function hasDirtyInput(detailRow) {
        if (!detailRow) return false;
        if (detailRow.dataset.dirty === 'true' || detailRow.querySelector('[data-dirty="true"]')) {
            return true;
        }
        var fields = detailRow.querySelectorAll('input, textarea, select');
        for (var i = 0; i < fields.length; i++) {
            var el = fields[i];
            if (el.disabled) continue;
            if (touchedControls && !touchedControls.has(el)) continue;
            var tag = el.tagName.toLowerCase();
            if (tag === 'input') {
                var type = (el.type || 'text').toLowerCase();
                if (NON_DIRTY_INPUT_TYPES.has(type)) continue;
                if (type === 'hidden') {
                    if (!touchedControls) continue;
                    var initialHidden = hiddenInitials && hiddenInitials.has(el) ? hiddenInitials.get(el) : '';
                    if (el.value !== initialHidden) return true;
                    continue;
                }
                if (el.readOnly && !touchedControls) continue;
                if (type === 'checkbox' || type === 'radio') {
                    if (el.checked !== el.defaultChecked) return true;
                } else if (type === 'file') {
                    if (el.files && el.files.length > 0) return true;
                } else if (type === 'range' || type === 'color') {
                    if (el.hasAttribute('value') ? el.value !== el.defaultValue : true) return true;
                } else if (el.value !== el.defaultValue) {
                    return true;
                }
            } else if (tag === 'textarea') {
                if (el.readOnly && !touchedControls) continue;
                if (el.value !== el.defaultValue) return true;
            } else if (tag === 'select') {
                if (isSelectDirty(el)) return true;
            }
        }
        if (contentEditableInitials) {
            var editables = detailRow.querySelectorAll('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]');
            for (var c = 0; c < editables.length; c++) {
                if ((!touchedControls || touchedControls.has(editables[c])) &&
                    contentEditableInitials.has(editables[c]) &&
                    editables[c].textContent !== contentEditableInitials.get(editables[c])) {
                    return true;
                }
            }
        }
        return false;
    }

    function clearLazyContent(detailRow) {
        if (!detailRow) return;
        var content = getLazyContent(detailRow);
        if (!content) return;
        // A fast cursor move (e.g. forum-review.js's j/k) can collapse this row
        // while its table-expand:load fetch is still in flight; without this abort,
        // htmx still swaps the late response into `content` once it arrives, even
        // though the row is hidden and its content was already cleared -- two live
        // copies of a fixed-id detail fragment (self-review, issue #1477).
        if (window.htmx) window.htmx.trigger(content, 'htmx:abort');
        content.innerHTML = '';
        delete content.dataset.tableExpandLoaded;
    }

    function hideDetail(table, rowId, opts) {
        var dataRow = getDataRow(table, rowId);
        var detailRow = getDetailRow(table, rowId);
        var force = !!(opts && opts.force);
        if (detailRow) {
            detailRow.classList.add('hidden');
            if (isLazy(table) && (force || !hasDirtyInput(detailRow))) {
                clearLazyContent(detailRow);
            }
        }
        if (dataRow) {
            dataRow.dataset.expanded = 'false';
            var btn = getToggleButton(dataRow);
            if (btn) btn.setAttribute('aria-expanded', 'false');
        }
    }

    // An open row shows its full text; a cell taller than about half the panel it sits in scrolls
    // inside itself instead (the CSS reads --oc-row-max, 50vh when the table is in no panel).
    function setRowMax(table) {
        var host = table.closest('[data-panel-body]');
        var h = host ? host.clientHeight : 0;
        if (h > 0) table.style.setProperty('--oc-row-max', Math.max(96, Math.round(h / 2)) + 'px');
        else table.style.removeProperty('--oc-row-max');
    }

    var liveRegionEl = null;
    function announceCollapseBlocked(label) {
        var msg = label
            ? 'Unsaved edits in "' + label + '" — save or clear them first.'
            : 'Unsaved edits in this row — save or clear them before closing.';
        if (window.toast && typeof window.toast.info === 'function') {
            window.toast.info(msg);
        }
        if (!liveRegionEl || !liveRegionEl.isConnected) {
            liveRegionEl = document.createElement('div');
            liveRegionEl.setAttribute('data-table-expand-status', '');
            liveRegionEl.setAttribute('role', 'status');
            liveRegionEl.setAttribute('aria-live', 'polite');
            liveRegionEl.className = 'sr-only';
            liveRegionEl.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;';
            document.body.appendChild(liveRegionEl);
        }
        liveRegionEl.textContent = '';
        liveRegionEl.textContent = msg;
    }

    // True when the table's open row sits under a collapsed tree branch (class `hidden`, issue #501):
    // its detail is open but off screen, so a key must act on the focused row, not on it.
    function openRowHidden(table, rowId) {
        var row = rowId === null ? null : getDataRow(table, rowId);
        return !!row && row.classList.contains('hidden');
    }

    function notifyCollapseBlocked(table, rowId, reason) {
        var dataRow = getDataRow(table, rowId);
        var label = null;
        if (dataRow && dataRow.classList.contains('hidden')) {
            // The blocking row is off screen (issue #501): ask the tree to open its branches so the
            // viewer sees the row and its unsaved detail, put the cursor there, and name it in the notice.
            dataRow.dispatchEvent(new CustomEvent('table:reveal-row', { bubbles: true, detail: { rowId: rowId } }));
            if (!dataRow.classList.contains('hidden')) focusRow(table, dataRow);
            var lab = dataRow.querySelector('[data-row-label]');
            label = lab ? lab.textContent.trim() : null;
        }
        if (dataRow) {
            dataRow.dispatchEvent(new CustomEvent('table:collapse-blocked', {
                bubbles: true,
                detail: { rowId: rowId, reason: reason }
            }));
        }
        if (reason === 'dirty') {
            announceCollapseBlocked(label);
        }
    }

    function pushExpandLayer(tableId, rowId) {
        if (!window.keymap) return;
        window.keymap.pushLayer('table-expand.' + tableId, function (event) {
            var live = tableId ? document.getElementById(tableId)
                : getTables().filter(function (t) { return getState(t).expandedRowId === rowId; })[0];
            if (!live) return;
            // Innermost-first Esc unwinding (oconeco-ui#331): while focus is in a typing target,
            // leave the field first instead of collapsing the expanded row underneath.
            var active = document.activeElement;
            var typingEl = isTypingTarget(active) ? active
                : (event && event.target && isTypingTarget(event.target) ? event.target : null);
            if (typingEl) {
                if (typeof typingEl.blur === 'function') typingEl.blur();
                // Blurring drops focus on <body>, so j/k would restart at the first row. Hand focus
                // back to the row being edited so the cursor keys continue from it (issue #356).
                var ae = document.activeElement;
                if (!ae || ae === document.body) {
                    var editedRow = getDataRow(live, rowId);
                    // Not a row hidden under a collapsed branch: it cannot take focus (issue #501).
                    if (editedRow && !editedRow.classList.contains('hidden')) focusRow(live, editedRow);
                }
                pushExpandLayer(tableId, rowId);
                return;
            }
            // Never silently collapse and wipe a row carrying unsaved user input.
            if (hasDirtyInput(getDetailRow(live, rowId))) {
                pushExpandLayer(tableId, rowId);
                notifyCollapseBlocked(live, rowId, 'dirty');
                return;
            }
            collapse(live, rowId);
        });
    }

    // A tree-table row under a collapsed branch is class `hidden` (table-tree.js, issues #106,
    // #501): its open detail row stays closed on screen until the branch opens again, whatever
    // path asked to show it (a click, a restore after Back, a re-render).
    function revealDetail(dataRow, detailRow) {
        if (detailRow && !dataRow.classList.contains('hidden')) detailRow.classList.remove('hidden');
    }

    function expand(table, rowId) {
        var st = getState(table);
        if (st.expandedRowId === rowId) return;

        var prevId = st.expandedRowId;
        // Opening another row closes the open one. If that one is hidden under a collapsed branch
        // and holds unsaved input, closing it would lose the input where nobody can see it: refuse,
        // and show the blocking row instead (issue #501). A visible open row keeps today's behaviour.
        if (prevId !== null && openRowHidden(table, prevId) && hasDirtyInput(getDetailRow(table, prevId))) {
            notifyCollapseBlocked(table, prevId, 'dirty');
            return;
        }
        if (prevId !== null) {
            hideDetail(table, prevId, { force: true });
            var prevRow = getDataRow(table, prevId);
            if (prevRow) {
                prevRow.dispatchEvent(new CustomEvent('table:collapse', { bubbles: true, detail: { rowId: prevId } }));
            }
        }

        var dataRow = getDataRow(table, rowId);
        var detailRow = getDetailRow(table, rowId);
        if (!dataRow || !canExpand(table, detailRow)) return;

        setRowMax(table);
        if (detailRow) revealDetail(dataRow, detailRow);
        dataRow.dataset.expanded = 'true';
        var btn = getToggleButton(dataRow);
        if (btn) btn.setAttribute('aria-expanded', 'true');

        st.expandedRowId = rowId;
        pushExpandLayer(table.id, rowId);

        if (!detailRow) {
            dataRow.dispatchEvent(new CustomEvent('table:expand', { bubbles: true, detail: { rowId: rowId } }));
            return;
        }
        detailRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        if (isLazy(table)) {
            // Keep the single-live-lazy-fragment invariant (#1477) if another lazy row kept its
            // DOM while hidden due to dirty input.
            table.querySelectorAll('[data-table-expand-content][data-table-expand-loaded="true"]').forEach(function (el) {
                if (!detailRow.contains(el) && el.closest('table[data-table-expand]') === table) {
                    clearLazyContent(el.closest('tr'));
                }
            });
            triggerLazyLoad(getLazyContent(detailRow));
        }
        recordHiddenInitials(detailRow);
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

    // Workspace tables (mode 'panel'): the row's details load into the page's panel. The loaded row
    // is marked aria-current so the page (and a screen reader) can tell which one the panel shows.
    // htmx puts `htmx-request` on the requesting element, and with no `source` that is <body>, which
    // makes every `.htmx-indicator` on the page show (issue #410: the table's Loading line shoved the
    // rows down on each click). A hidden element is the source instead: nothing inside it, so no
    // indicator shows. It is keyed by the panel target (not the table), because htmx queues requests
    // per source element: a table re-rendered by a sort, page change or poll is a new node, and a
    // per-table source would give each re-render its own queue, letting a slow earlier response land
    // after, and over, a newer row's panel. Same keying lives in htmx-resilience.js (Retry); keep
    // the two in step (property `_ocPanelSource` on the target element).
    function panelSource(targetEl) {
        document.querySelectorAll('[data-table-panel-source]').forEach(function (old) {
            if (!old._ocPanelOwner || !old._ocPanelOwner.isConnected) old.remove();
        });
        if (targetEl._ocPanelSource && targetEl._ocPanelSource.isConnected) return targetEl._ocPanelSource;
        var el = document.createElement('span');
        el.hidden = true;
        el.setAttribute('data-table-panel-source', '');
        el._ocPanelOwner = targetEl;
        document.body.appendChild(el);
        targetEl._ocPanelSource = el;
        return el;
    }

    function loadPanel(table, row) {
        var href = row.dataset.panelHref;
        var target = table.dataset.detailsPanelTarget;
        var targetEl = target ? document.querySelector(target) : null;
        if (!href || !targetEl || !window.htmx) return;
        getDataRows(table).forEach(function (r) {
            if (r !== row) r.removeAttribute('aria-current');
        });
        row.setAttribute('aria-current', 'true');
        window.htmx.ajax('GET', href, { source: panelSource(targetEl), target: target, swap: 'innerHTML' });
        row.dispatchEvent(new CustomEvent('table:panel', { bubbles: true, detail: { rowId: rowIdFromElement(table, row) } }));
    }

    // Anything that has its own click behaviour keeps it: links, buttons, fields, labels, a
    // details/summary, an htmx trigger, a contenteditable, or markup that opts out explicitly.
    var OWN_CLICK = 'a, button, input, select, textarea, label, summary, details, [contenteditable=""], ' +
        '[contenteditable="true"], [hx-get], [hx-post], [hx-put], [hx-patch], [hx-delete], ' +
        '[data-hx-get], [data-hx-post], [role="button"], [role="link"], [data-no-row-expand], [popover], dialog';

    function hasOwnClick(row, target) {
        var el = target && target.closest ? target.closest(OWN_CLICK) : null;
        // The row itself may carry hx-get (a self-polling row, TableRow.pollHref): that is not a
        // click behaviour, so only elements inside the row count.
        return !!el && el !== row && row.contains(el);
    }

    // "A click that ends a text selection does nothing" (UI policy §5).
    function endsSelection(row) {
        var sel = window.getSelection ? window.getSelection() : null;
        if (!sel || sel.isCollapsed || sel.toString().trim() === '') return false;
        return row.contains(sel.anchorNode) || row.contains(sel.focusNode);
    }

    // The selected row (issue #178): the keyboard cursor / last clicked or expanded row. One per
    // table, kept after focus leaves it; CSS (table.html) gives it the heavy tint plus accent bar.
    function markSelected(table, row) {
        getDataRows(table).forEach(function (r) {
            if (r !== row && r.dataset.selected) delete r.dataset.selected;
        });
        if (row.dataset.selected !== "true") row.dataset.selected = "true";
        getState(table).selectedRowId = rowIdFromElement(table, row);
    }

    // A swap (poll redraw, history restore) re-renders the rows without data-selected; put it back
    // on the remembered row. If that row is gone (paged away), forget it.
    function restoreSelectedState(table) {
        var st = getState(table);
        if (st.selectedRowId === null) return;
        var row = getDataRow(table, st.selectedRowId);
        if (!row) { st.selectedRowId = null; return; }
        markSelected(table, row);
    }

    function setActiveIndex(table, row) {
        var st = getState(table);
        var idx = getDataRows(table).indexOf(row);
        if (idx >= 0) st.activeIndex = idx;
        markSelected(table, row);
    }

    function bindRow(table, row) {
        if (row.dataset.tableExpandBound === 'true') return;
        row.dataset.tableExpandBound = 'true';

        // Keeps activeIndex in sync with whichever row holds focus, however it got there (Tab, a
        // click on a row checkbox, or a page script restoring focus). focusin, not focus: it also
        // fires for a focused child (a row checkbox), which never fires the row's own focus event.
        // Every reader of activeIndex (moveCursor, toggle, activeRow) relies on this one sync.
        row.addEventListener('focusin', function () {
            // A click on a row that does nothing (mode none) must not paint the selected accent:
            // it would read as "opened". Keyboard focus (j/k, Tab) still marks the cursor row.
            if (mode(table) === 'none' && !row.matches(':focus-visible')) {
                var at = getDataRows(table).indexOf(row);
                if (at >= 0) getState(table).activeIndex = at;
                // The cursor moved by pointer: drop the old accent rather than leave it on a row
                // that is no longer where j/k will continue from.
                getDataRows(table).forEach(function (r) { if (r.dataset.selected) delete r.dataset.selected; });
                getState(table).selectedRowId = null;
                return;
            }
            setActiveIndex(table, row);
        });

        row.addEventListener('click', function (event) {
            if (event.defaultPrevented || hasOwnClick(row, event.target) || endsSelection(row)) return;
            var rowId = rowIdFromElement(table, row);
            if (rowId === null) return;
            if (mode(table) === 'none') return;
            setActiveIndex(table, row);
            if (mode(table) === 'panel') {
                loadPanel(table, row);
                return;
            }
            if (notExpandable(table, row)) return;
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
            if (mode(table) === 'panel') {
                loadPanel(table, row);
                return;
            }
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
        if (!dataRow || !canExpand(table, detailRow)) {
            st.expandedRowId = null;
            // Paging swapped in rows without the open one: drop its Escape layer too, or the next
            // Escape pops a layer whose callback does nothing (issue #21).
            if (window.keymap) window.keymap.popLayer('table-expand.' + table.id);
            return;
        }

        if (detailRow) revealDetail(dataRow, detailRow);
        dataRow.dataset.expanded = 'true';
        var btn = getToggleButton(dataRow);
        if (btn) btn.setAttribute('aria-expanded', 'true');
        if (!detailRow) return;

        // The swap that triggered this restore re-rendered the table from scratch, so the
        // placeholder's own content div is freshly empty regardless of what the prior instance
        // held -- re-fetch rather than leaving it blank. triggerLazyLoad() is what keeps this
        // call -- made on every single htmx load anywhere on the page, not just after a real
        // table rebuild -- from re-fetching a detail panel that's already loaded or loading.
        if (isLazy(table)) {
            triggerLazyLoad(getLazyContent(detailRow));
        }
    }

    function bindAllTables() {
        getTables().forEach(function (table) {
            bindRows(table);
            recordHiddenInitials(table);
            restoreExpandedState(table);
            restoreSelectedState(table);
            watchSize(table);
            refreshExpandable(table);
        });
    }

    function focusedTable() {
        var active = document.activeElement;
        return active && active.closest ? active.closest('table[data-table-expand]') : null;
    }

    // Resolves which table a keyboard shortcut should act on: the table containing the
    // currently focused element, or (with no ambiguity) the page's one expandable table.
    // With several tables and none focused, Enter/e/o still do nothing (they act on a row the
    // user is already on); only the j/k cursor keys reach in, via cursorTable() below (issue #162).
    function currentTable(tables) {
        if (tables.length === 0) return null;
        var closestTable = focusedTable();
        if (closestTable) return closestTable;
        return tables.length === 1 ? tables[0] : null;
    }

    function visibleRows(table) {
        return getDataRows(table).filter(function (r) { return !r.classList.contains('hidden'); });
    }

    // A table the cursor can enter: rendered (not inside a folded panel or display:none) and holding
    // at least one visible data row. Document order, so "next table" is the next one down the page.
    function visibleTables() {
        return getTables().filter(function (t) {
            return t.getClientRects().length > 0 && visibleRows(t).length > 0;
        });
    }

    // [data-default-table="<table id>"] on any ancestor (typically <main>) names the table j enters
    // first; otherwise the first visible table.
    function defaultTable(tables) {
        var holder = document.querySelector('[data-default-table]');
        var wanted = holder ? holder.getAttribute('data-default-table') : null;
        for (var i = 0; i < tables.length; i++) {
            if (wanted && tables[i].id === wanted) return tables[i];
        }
        return tables[0] || null;
    }

    // Table for the row-cursor keys (j/k and ArrowDown/ArrowUp). When focus is already inside a
    // table, all four keys move within that table. When nothing inside a table is focused, only
    // the plain letters j/k reach in -- ArrowDown/ArrowUp keep scrolling the page on both
    // single-table and multi-table pages (issue #333) -- and the cursor starts on the first
    // visible row of the focused panel's table, else the default/first visible table (`entered`
    // tells the caller to focus that row directly).
    function cursorTable(event) {
        var table = focusedTable();
        if (table) return { table: table, entered: false };
        if (event.key !== 'j' && event.key !== 'k') return null;
        var visible = visibleTables();
        if (visible.length === 0) return null;
        // Focus on a panel (e.g. after the panel jump key) means "this panel's table", ahead of the default.
        var active = document.activeElement;
        var panel = active && active.closest ? active.closest('[data-panel]') : null;
        var inPanel = panel ? visible.filter(function (t) { return panel.contains(t); }) : [];
        // A panel that holds tables but shows none (folded, issue #164): j/k do nothing rather than
        // jumping to some other panel's table. `z` unfolds it, then j enters.
        if (panel && !inPanel.length && panel.querySelector('table[data-table-expand]')) return null;
        var entry = inPanel.length ? inPanel[0] : defaultTable(visible);
        return entry ? { table: entry, entered: true } : null;
    }

    function focusRow(table, row) {
        var all = getDataRows(table);
        getState(table).activeIndex = all.indexOf(row);
        markSelected(table, row);
        row.focus();
        // Focus alone scrolls only if the row is off-screen; nearest keeps an on-screen row still.
        if (row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    }

    function isTypingTarget(target) {
        // Single rule lives in keymap.js (checkbox/radio/button-like inputs are not typing targets).
        return window.keymap.isTypingTarget(target);
    }

    // ArrowUp/ArrowDown share a binding with j/k; a focused radio or range input keeps the arrows.
    function keepsArrow(event) {
        return event.key.indexOf('Arrow') === 0 && window.keymap.keepsArrowKeys(event.target);
    }

    // True for an element inside ANY tbody row that is not a data row: an open detail row, an
    // empty-state row, a group header, or a row of a table nested in a detail form. That breadth is
    // deliberate: such rows' checkboxes, buttons and links belong to their own content, so the
    // row-cursor keys must leave them alone instead of pulling focus back out to the data rows
    // (issues #26, #41).
    function inNonDataRow(table, target) {
        var tr = target && target.closest ? target.closest('tbody > tr') : null;
        return !!tr && table.contains(tr) && rowIdFromElement(table, tr) === null;
    }

    // The leading glyph is the row's link (UI policy §5); older markup falls back to its first link.
    function openRowLink(row) {
        var link = row.querySelector('a[data-row-link]') || row.querySelector('a[href]');
        if (!link) return false;
        link.click();
        return true;
    }

    function focusedDataRow(table) {
        var active = document.activeElement;
        return active && rowIdFromElement(table, active) !== null ? active : null;
    }

    function moveCursor(table, delta) {
        var st = getState(table);
        var all = getDataRows(table);
        // A tree-table row under a collapsed ancestor is class `hidden` (table-tree.js, issue #106):
        // it can't take focus, so the cursor steps over it. No other data row is ever hidden.
        var rows = all.filter(function (r) { return !r.classList.contains('hidden'); });
        if (rows.length === 0) return;
        // The remembered row can itself be hidden (its ancestor was collapsed after the cursor
        // landed on it, issue #110). Start from the nearest visible row above it in document order
        // (its collapsed ancestor), so j/k move relative to that, not from the top of the table.
        var from = st.activeIndex;
        while (from > 0 && all[from] && all[from].classList.contains('hidden')) from--;
        var at = rows.indexOf(all[from]);
        var next = at < 0 ? 0 : at + delta;
        if (at >= 0 && (next < 0 || next > rows.length - 1) && crossTables(table, delta)) return;
        if (next < 0) next = 0;
        if (next > rows.length - 1) next = rows.length - 1;
        st.activeIndex = all.indexOf(rows[next]);
        rows[next].focus();
    }

    // At a table's last row j continues on the next visible table's first row, and k at the first row
    // on the previous table's last row (issue #162). A table opts out with data-cursor-wrap="stop";
    // the cursor then stays put at the edge, as it always did. Returns true when focus moved.
    function crossTables(table, delta) {
        if (table.getAttribute('data-cursor-wrap') === 'stop') return false;
        var tables = visibleTables();
        var idx = tables.indexOf(table);
        var target = idx < 0 ? null : tables[idx + (delta > 0 ? 1 : -1)];
        if (!target) return false;
        var rows = visibleRows(target);
        focusRow(target, delta > 0 ? rows[0] : rows[rows.length - 1]);
        return true;
    }

    // Drop the remembered open row (and its keymap layer) for one table.
    function forgetOpenRow(table) {
        var st = getState(table);
        st.selectedRowId = null;
        if (st.expandedRowId !== null) {
            st.expandedRowId = null;
            if (window.keymap) window.keymap.popLayer('table-expand.' + table.id);
        }
    }

    // The snapshot also keeps whichever row was open when the user paged away. The in-memory
    // state usually no longer names it (a page change normally nulls it, though a Back inside the
    // settle window can leave it set), so the row can show open yet be untracked: its first click
    // re-"expands" it (looks dead), opening another leaves two open, and a lazy table gets a
    // second copy of the fixed-id detail. Collapse it instead of adopting it, matching what a
    // cache-miss restore shows (a fresh, all-collapsed page).
    function collapseStaleOpenRows() {
        getTables().forEach(function (table) {
            getDataRows(table).forEach(function (row) {
                if (row.dataset.expanded === 'true') hideDetail(table, rowIdFromElement(table, row), { force: true });
            });
            forgetOpenRow(table);
        });
    }

    // ---- Rows with nothing to expand (oconeco-ui#181) ----------------------------------------
    // In a one-line table (mode inline) a row whose cells are all shown whole has nothing more to
    // reveal: it draws no expand cue (the generic expand glyph is hidden, the toggle disabled) and a
    // click on it does nothing. "Cut off" is measured like hover-card.js does: a clip box taller than
    // its line, or it or anything inside it wider than the space it has. Only layout can say, so this
    // runs when the table is first laid out and again whenever its width changes.
    function clipIsCutOff(box) {
        if (box.clientHeight > 0 && box.scrollHeight > box.clientHeight + 1) return true;
        var els = [box].concat(Array.prototype.slice.call(box.querySelectorAll('*')));
        for (var i = 0; i < els.length; i++) {
            if (els[i].clientWidth > 0 && els[i].scrollWidth > els[i].clientWidth + 1) return true;
        }
        return false;
    }

    function rowHasMore(row) {
        var clips = row.querySelectorAll('[data-hover-card-clip]');
        // No clip boxes means markup this file cannot measure: assume there is more, as before.
        if (clips.length === 0) return true;
        for (var i = 0; i < clips.length; i++) {
            if (clipIsCutOff(clips[i])) return true;
        }
        return false;
    }

    function setExpandable(row, has) {
        row.dataset.expandable = has ? 'true' : 'false';
        var btn = getToggleButton(row);
        if (!btn) return;
        btn.disabled = !has;
        if (!has) btn.removeAttribute('aria-expanded');
        else if (!btn.hasAttribute('aria-expanded')) btn.setAttribute('aria-expanded', 'false');
        // The generic expand glyph is only a cue; an entity icon is the row's glyph and stays.
        btn.style.visibility = (!has && btn.hasAttribute('data-expand-cue')) ? 'hidden' : '';
    }

    function refreshExpandable(table) {
        if (mode(table) !== 'inline' || table.getClientRects().length === 0) return;
        getDataRows(table).forEach(function (row) {
            // An open row is unclamped, so nothing in it reads as cut off; leave its state alone.
            if (row.dataset.expanded === 'true') return;
            setExpandable(row, rowHasMore(row));
        });
    }

    function notExpandable(table, row) {
        if (mode(table) === 'none') return true;
        return mode(table) === 'inline' && row && row.dataset.expandable === 'false';
    }

    var refreshTimer = null;
    function refreshAllSoon() {
        if (refreshTimer) window.clearTimeout(refreshTimer);
        refreshTimer = window.setTimeout(function () {
            refreshTimer = null;
            getTables().forEach(refreshExpandable);
        }, 100);
    }

    var sizeWatcher = window.ResizeObserver ? new window.ResizeObserver(refreshAllSoon) : null;
    var watchedTables = typeof WeakSet === 'function' ? new WeakSet() : null;
    function watchSize(table) {
        if (table.dataset.tableExpandWatched === 'true' && (!watchedTables || watchedTables.has(table))) return;
        table.dataset.tableExpandWatched = 'true';
        if (watchedTables) watchedTables.add(table);
        if (sizeWatcher) sizeWatcher.observe(table); // also fires once on observe: the first measurement
    }
    function unwatchSize(table) {
        if (!table || table.dataset.tableExpandWatched !== 'true') return;
        delete table.dataset.tableExpandWatched;
        if (watchedTables) watchedTables.delete(table);
        if (sizeWatcher) sizeWatcher.unobserve(table);
    }
    // Gecko's ResizeObserver holds strong references to observed targets: unobserve detached tables
    // before HTMX removes or swaps them out so long-lived polling pages do not retain old DOM subtrees
    // (oconeco-ui#303). Clearing dataset.tableExpandWatched also makes HTMX's recursive child cleanup idempotent.
    document.addEventListener('htmx:beforeCleanupElement', function (event) {
        var el = (event.detail && event.detail.elt) || event.target;
        if (!el) return;
        if (el.matches && el.matches('[data-table-expand-watched="true"]')) {
            unwatchSize(el);
        }
        if (el.querySelectorAll) {
            el.querySelectorAll('[data-table-expand-watched="true"]').forEach(unwatchSize);
        }
    });
    if (!sizeWatcher) window.addEventListener('resize', refreshAllSoon);
    // A table inside a folded panel has no layout until the panel opens.
    document.addEventListener('oconeco:panel-toggle', refreshAllSoon);
    // The split rail collapsing or a column drag changes every table's width (oconeco-ui#338).
    document.addEventListener('oconeco:layout-change', refreshAllSoon);

    // Cache-miss Back (issue #93): the fetched page arrives all-collapsed, but the in-memory
    // open-row state can still name the row that was open before paging. htmx.onLoad runs in the
    // settle phase (defaultSettleDelay after the paging swap), so a Back inside that window finds
    // the paging swap's own onLoad still pending, and the restore swap's onLoad pass (which runs
    // inside the swap, before htmx:historyRestore) calls restoreExpandedState() against the fresh
    // page and reopens that row. Forget the state just before the swap, on htmx:historyCacheMissLoad.
    document.addEventListener('htmx:historyCacheMissLoad', function () {
        getTables().forEach(forgetOpenRow);
    });

    // htmx's history snapshot is an innerHTML string: the data-table-expand-bound attributes
    // survive into a cache-hit Back restore, but the listeners do not. Without this, bindRow()
    // and bindToggleButton() skip every restored row as "already bound" and clicks do nothing.
    // Runs after the restore's own htmx:load pass, so it clears the stale flags and rebinds.
    // Skipped on a cache-miss restore (detail.cacheMiss): htmx swaps the fresh server page and
    // settles it first, so htmx.onLoad has already bound the new rows; clearing the flags here
    // would bind each row a second time.
    // (Stripping on htmx:beforeHistorySave instead would mutate the live page, whose rows still
    // have listeners, and double-bind them on the next load.)
    document.addEventListener('htmx:historyRestore', function (event) {
        if (event.detail && event.detail.cacheMiss) return;
        document.querySelectorAll('[data-table-expand-bound]').forEach(function (el) {
            delete el.dataset.tableExpandBound;
        });
        document.querySelectorAll('[data-table-expand-watched]').forEach(function (el) {
            if (!watchedTables || !watchedTables.has(el)) delete el.dataset.tableExpandWatched;
        });
        collapseStaleOpenRows();
        bindAllTables();
    });

    if (window.htmx) {
        window.htmx.onLoad(function (el) {
            bindAllTables();
            recordHiddenInitials(el);
            reinitSaytComboboxes(el);
        });
    } else {
        document.addEventListener('DOMContentLoaded', bindAllTables);
    }

    // ---- Pager (issue #193) -------------------------------------------------------------------
    // oconeco/table :: pager renders each bar with data-pager-bar plus data-page / data-pages (1-based
    // current, last), data-page-href (the pager link with __PAGE__ = the 0-based page), data-size-href
    // (page 0 with __SIZE__) and, for an in-place table, data-in-place + data-swap-target (+ hx-push-url
    // and hx-indicator, which htmx reads off the bar when it is the request's source element).
    // The page box, the Rows select and the [ ] keys all go through pagerGo()/pagerSetSize() below.
    function pagerBarOf(el) {
        return el && el.closest ? el.closest('[data-pager-bar]') : null;
    }

    function pagerNavigate(bar, href) {
        if (bar.getAttribute('data-in-place') === 'true' && window.htmx) {
            window.htmx.ajax('GET', href, { source: bar, target: bar.getAttribute('data-swap-target'), swap: 'outerHTML' });
        } else {
            window.location.assign(href);
        }
    }

    // Goes to 1-based [page], clamped to 1..last. Returns true when it navigated (false: already there,
    // or the bar has no link template).
    function pagerGo(bar, page) {
        var pages = parseInt(bar.getAttribute('data-pages'), 10) || 1;
        var current = parseInt(bar.getAttribute('data-page'), 10) || 1;
        var template = bar.getAttribute('data-page-href');
        var target = Math.min(Math.max(page, 1), pages);
        if (!template || target === current) return false;
        pagerNavigatingUntil = Date.now() + 1500;
        pagerRemember(bar);
        pagerNavigate(bar, template.replace('__PAGE__', String(target - 1)));
        return true;
    }

    // The in-place swap replaces the whole table wrap, including the focused row (its id changes on the
    // next page), so focus drops to <body> and the [ ] keys would lose the table they were paging. Remember
    // the table (by id, on the bar) and the focused row's index before navigating; pagerRestoreAfterSwap()
    // puts focus back on that table's row at the same index (clamped; a short last page has fewer rows).
    var pagerLast = null; // { tableId, index } index -1 = focus was not on a data row
    function pagerRemember(bar) {
        var tableId = bar.getAttribute('data-table-id');
        var table = tableId ? document.getElementById(tableId) : null;
        var index = -1;
        if (table && document.activeElement) {
            var row = document.activeElement.closest ? document.activeElement.closest('tbody > tr') : null;
            index = row ? getDataRows(table).indexOf(row) : -1;
        }
        pagerLast = tableId ? { tableId: tableId, index: index } : null;
    }

    document.addEventListener('htmx:afterSettle', function () {
        stateByTableId.forEach(function (st, tableId) {
            if (st.expandedRowId !== null && tableId && !document.getElementById(tableId)) {
                st.expandedRowId = null;
                if (window.keymap) window.keymap.popLayer('table-expand.' + tableId);
            }
        });
        var last = pagerLast;
        if (!last || last.index < 0) return;
        pagerLast = { tableId: last.tableId, index: -1 }; // once per paging action, never on an unrelated swap
        var table = document.getElementById(last.tableId);
        if (!table) return;
        // Only when the swap dropped focus; if the user already moved somewhere else, leave it.
        var active = document.activeElement;
        if (active && active !== document.body && document.contains(active)) return;
        var rows = visibleRows(table);
        if (rows.length) focusRow(table, rows[Math.min(last.index, rows.length - 1)]);
    });

    // Previous/Next are plain links htmx handles itself, so they never pass through pagerGo(): record the
    // table here too, or a mouse click in table b followed by ] pages the default table instead.
    document.addEventListener('click', function (event) {
        var link = event.target && event.target.closest ? event.target.closest('a[data-pager]') : null;
        var bar = link ? pagerBarOf(link) : null;
        if (bar) pagerRemember(bar);
    }, true);

    function pagerSetSize(bar, size) {
        var template = bar.getAttribute('data-size-href');
        if (!template || !(size > 0)) return;
        pagerRemember(bar);
        // view-prefs-toolbar.js listens: it saves the page-size view pref (and syncs the form's size field).
        document.dispatchEvent(new CustomEvent('oconeco:page-size-change', { detail: { size: size, source: bar } }));
        pagerNavigate(bar, template.replace('__SIZE__', String(size)));
    }

    // Typed page number: digits only; anything else puts the current number back. Enter and the blur that
    // follows a swap must not navigate twice, so a commit within pagerNavigatingUntil is ignored. That state
    // is a JS variable, never a DOM attribute (htmx's history snapshot would save an attribute and leave the
    // box dead after Back), and it also clears when a request ends, fails, or the page is restored.
    var pagerNavigatingUntil = 0;
    function pagerClearNavigating() { pagerNavigatingUntil = 0; }
    document.addEventListener('htmx:afterRequest', function (event) {
        pagerClearNavigating();
        if (pagerLast && event.detail && event.detail.failed) pagerLast = { tableId: pagerLast.tableId, index: -1 };
    });
    document.addEventListener('htmx:historyRestore', pagerClearNavigating);
    window.addEventListener('pageshow', pagerClearNavigating);

    function pagerCommitInput(input) {
        var bar = pagerBarOf(input);
        if (!bar || Date.now() < pagerNavigatingUntil) return;
        var current = parseInt(bar.getAttribute('data-page'), 10) || 1;
        var raw = input.value.trim();
        if (/^\d+$/.test(raw) && pagerGo(bar, parseInt(raw, 10))) {
            pagerNavigatingUntil = Date.now() + 1500;
            return;
        }
        input.value = String(current);
    }

    document.addEventListener('focusout', function (event) {
        var input = event.target;
        if (!input.matches || !input.matches('[data-pager-input]')) return;
        var bar = pagerBarOf(input);
        // Focus moving to another control in the same pager (Previous, Next, Rows) is that control's click:
        // drop the typed number instead of also navigating to it.
        if (bar && event.relatedTarget && bar.contains(event.relatedTarget)) {
            input.value = String(parseInt(bar.getAttribute('data-page'), 10) || 1);
            return;
        }
        pagerCommitInput(input);
    });

    document.addEventListener('change', function (event) {
        var select = event.target;
        if (!select.matches || !select.matches('[data-pager-size]')) return;
        var bar = pagerBarOf(select);
        if (bar) pagerSetSize(bar, parseInt(select.value, 10));
    });

    // The table the [ ] keys act on: the one holding focus, else the one last paged, else the page's
    // data-default-table, else the only table on the page that has a pager. Null when none (the keys then
    // do nothing).
    function pagerBarForKeys() {
        var wrap = null;
        var active = document.activeElement;
        if (active && active.closest) wrap = active.closest('[data-table-wrap]');
        if (!wrap && pagerLast) {
            var last = document.getElementById(pagerLast.tableId);
            wrap = last && last.closest ? last.closest('[data-table-wrap]') : null;
        }
        if (!wrap) {
            var holder = document.querySelector('[data-default-table]');
            var wanted = holder ? holder.getAttribute('data-default-table') : null;
            var table = wanted ? document.getElementById(wanted) : null;
            wrap = table && table.closest ? table.closest('[data-table-wrap]') : (wanted ? document.getElementById(wanted + '-wrap') : null);
        }
        if (!wrap) {
            var wraps = Array.from(document.querySelectorAll('[data-table-wrap]')).filter(function (w) { return w.querySelector('[data-pager-bar]'); });
            if (wraps.length === 1) wrap = wraps[0];
        }
        return wrap ? wrap.querySelector('[data-pager-bar]') : null;
    }

    function pagerKey(delta) {
        return function (event) {
            var bar = pagerBarForKeys();
            if (!bar) return;
            var current = parseInt(bar.getAttribute('data-page'), 10) || 1;
            var pages = parseInt(bar.getAttribute('data-pages'), 10) || 1;
            if (pagerGo(bar, current + delta)) event.preventDefault();
        };
    }

    // Minimal public hook (issue #1477): lets a page-specific script (e.g. forum-review.js) drive
    // expand/collapse programmatically -- for cursor-follow, where j/k should expand the newly
    // focused row without going through the click/toggle path this file already owns.
    // activeRow exposes the same activeIndex this file's own 'table-expand.toggle' handler reads
    // below, so a page overriding that binding (forum-review.js's legacyToggle) can fall back to
    // the exact original row-resolution instead of a document.activeElement guess that misses
    // whenever the cursor is on a row the browser hasn't literally focused.
    window.tableExpand = {
        snapshot: snapshot,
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
            if (isTypingTarget(event.target) || keepsArrow(event)) return;
            var hit = cursorTable(event);
            if (!hit) return;
            var table = hit.table;
            if (!hit.entered && inNonDataRow(table, event.target)) return;
            event.preventDefault();
            if (hit.entered) focusRow(table, visibleRows(table)[0]);
            else moveCursor(table, 1);
        }
    });

    window.keymap.register({
        id: 'table-expand.cursor-up',
        scope: 'table',
        keys: ['ArrowUp', 'k'],
        label: 'Move row cursor up',
        handler: function (event) {
            if (isTypingTarget(event.target) || keepsArrow(event)) return;
            var hit = cursorTable(event);
            if (!hit) return;
            var table = hit.table;
            if (!hit.entered && inNonDataRow(table, event.target)) return;
            event.preventDefault();
            if (hit.entered) focusRow(table, visibleRows(table)[0]);
            else moveCursor(table, -1);
        }
    });

    window.keymap.register({
        id: 'table-expand.open',
        scope: 'table',
        keys: ['Enter'],
        label: 'Open the focused row\'s primary link (a tree table with details: open its details)',
        handler: function (event) {
            var table = currentTable(getTables());
            if (!table) return;
            var row = focusedDataRow(table);
            if (!row) return;
            if (mode(table) === 'kit' && table.hasAttribute('data-table-tree')) {
                // Issue #501: in a tree with details, Enter is the keyboard twin of a row click.
                var rowId = rowIdFromElement(table, row);
                var st = getState(table);
                event.preventDefault();
                if (st.expandedRowId === rowId && hasDirtyInput(getDetailRow(table, rowId))) {
                    notifyCollapseBlocked(table, rowId, 'dirty');
                    return;
                }
                toggle(table, rowId);
                return;
            }
            if (openRowLink(row)) event.preventDefault();
        }
    });

    window.keymap.register({
        id: 'table-expand.toggle',
        scope: 'table',
        keys: ['e', 'F2'],
        typingGuard: true,
        label: 'Expand/collapse the current row',
        handler: function (event) {
            if (isTypingTarget(event.target)) return;
            var table = currentTable(getTables());
            if (!table) return;
            var st = getState(table);
            event.preventDefault();
            // An open row hidden under a collapsed branch is not what the user is looking at: act on
            // the focused row instead (issue #501).
            if (st.expandedRowId !== null && !openRowHidden(table, st.expandedRowId)) {
                if (hasDirtyInput(getDetailRow(table, st.expandedRowId))) {
                    notifyCollapseBlocked(table, st.expandedRowId, 'dirty');
                    return;
                }
                collapse(table, st.expandedRowId);
                return;
            }
            var rows = getDataRows(table);
            if (st.activeIndex >= 0 && st.activeIndex < rows.length) {
                if (mode(table) === 'panel') {
                    loadPanel(table, rows[st.activeIndex]);
                    return;
                }
                if (notExpandable(table, rows[st.activeIndex])) return;
                var rowId = rowIdFromElement(table, rows[st.activeIndex]);
                if (rowId !== null) toggle(table, rowId);
            }
        }
    });

    window.keymap.register({
        id: 'table-expand.open-detail',
        scope: 'table',
        keys: ['o'],
        label: 'Open the row\'s detail page',
        handler: function (event) {
            var table = currentTable(getTables());
            if (!table) return;
            var st = getState(table);
            var row = st.expandedRowId !== null && !openRowHidden(table, st.expandedRowId)
                ? getDataRow(table, st.expandedRowId) : focusedDataRow(table);
            if (row && openRowLink(row)) event.preventDefault();
        }
    });
    // Pager keys (issue #193). `[` / `]` collide with no browser shortcut; the single-character rule in
    // keymap.js keeps them quiet while typing. No `g [` / `g ]` (first/last page): tinykeys fires every
    // binding a keydown matches, so the `]` ending `g ]` would also fire plain `]` and two navigations race.
    window.keymap.register({ id: 'table-pager.prev', scope: 'table', keys: ['['], label: 'Previous page', handler: pagerKey(-1) });
    window.keymap.register({ id: 'table-pager.next', scope: 'table', keys: [']'], label: 'Next page', handler: pagerKey(1) });
    // Enter in the page box goes to that page. Not a single-character key, so it needs allowWhileTyping.
    window.keymap.register({
        id: 'table-pager.go',
        scope: 'table',
        keys: ['Enter'],
        label: 'Go to the typed page number',
        allowWhileTyping: true,
        handler: function (event) {
            if (event.target && event.target.matches && event.target.matches('[data-pager-input]')) {
                event.preventDefault();
                pagerCommitInput(event.target);
            }
        }
    });
})();
