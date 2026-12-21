/**
 * filters.js -- apply-on-change for every oconeco/filters :: panel (oconeco-ui#191).
 * Markup to copy: see the comment at the top of templates/oconeco/filters.html.
 *
 * DOM contract: form[data-filters-form][data-filters-panel=<panel id>] with hx-get / hx-target /
 * hx-trigger="filters:apply" already on it (the fragment writes them). This file decides WHEN to fire
 * that trigger and keeps the band count and the Clear button in step with the controls:
 *   - `change` on any control applies at once (a text field only if its value really changed, so a
 *     blur after the debounce already fired sends nothing);
 *   - `input` on a text-like control applies 300 ms after the last keystroke; Enter (the form's
 *     `change`, then `submit`) applies at once;
 *   - [data-filters-clear] resets every control to its "off" value ("" unless data-filter-off says
 *     otherwise; a checkbox is off when unchecked) and applies.
 * On every apply the request drops `page` (back to page 1) and copies sort/cols/size (override with
 * data-filters-keep="a,b" on the form) from the CURRENT URL: the table's in-place sort links change the
 * URL but never this form's DOM, so the DOM would revert the sort.
 *
 * Keyboard: `f` (keymap id filters.toggle) folds or unfolds the filters panel. No keydown listener of
 * its own, so Esc never reaches a field from here. No localStorage; open/closed is panel.js's job.
 * Without htmx the form degrades to a plain GET submit.
 */
(function () {
    'use strict';
    if (window.oconecoFiltersLoaded) return; // fand-app re-runs scripts inside a swapped <main>
    window.oconecoFiltersLoaded = true;

    var DELAY_MS = 300;
    var DEFAULT_KEEP = ['sort', 'cols', 'size'];
    var TEXTUAL = 'textarea, input:not([type]), input[type=text], input[type=search], input[type=email], ' +
        'input[type=url], input[type=tel], input[type=number], input[type=password]';
    var SKIP = 'input[type=hidden], input[type=submit], input[type=button], input[type=reset], button, fieldset, [data-filters-ignore]';

    var timers = new WeakMap();   // form -> pending debounce timer
    var applied = new WeakMap();  // form -> serialized state last sent (or rendered)

    function formOf(el) {
        return el && el.closest ? el.closest('form[data-filters-form]') : null;
    }

    function offOf(el) {
        var v = el.getAttribute('data-filter-off');
        return v === null ? '' : v;
    }

    // name -> [controls], skipping buttons, hidden inputs and anything marked data-filters-ignore.
    function groups(form) {
        var map = {};
        Array.prototype.forEach.call(form.elements, function (el) {
            if (!el.name || el.matches(SKIP)) return;
            (map[el.name] = map[el.name] || []).push(el);
        });
        return map;
    }

    function controlActive(el) {
        if (el.type === 'checkbox') return el.checked && el.value !== offOf(el);
        if (el.type === 'radio') return el.checked && el.value !== offOf(el);
        if (el.tagName === 'SELECT') {
            return Array.prototype.some.call(el.selectedOptions, function (o) { return o.value !== offOf(el); });
        }
        return el.value.trim() !== offOf(el);
    }

    function activeCount(form) {
        var groupMap = groups(form);
        return Object.keys(groupMap).filter(function (name) {
            return groupMap[name].some(controlActive);
        }).length;
    }

    function serialize(form) {
        return new URLSearchParams(new FormData(form)).toString();
    }

    // Band title ("Filters (2)") and the Clear button follow the controls.
    function refresh(form) {
        var n = activeCount(form);
        var title = document.getElementById(form.getAttribute('data-filters-panel') + '-title');
        if (title) title.textContent = n > 0 ? 'Filters (' + n + ')' : 'Filters';
        var clear = form.querySelector('[data-filters-clear]');
        if (clear) clear.hidden = n === 0;
        form.setAttribute('data-filters-active', String(n));
        return n;
    }

    function apply(form, force) {
        clearTimeout(timers.get(form));
        timers.delete(form);
        refresh(form);
        var state = serialize(form);
        if (!force && state === applied.get(form)) return;
        applied.set(form, state);
        if (window.htmx) window.htmx.trigger(form, 'filters:apply');
        else form.submit();
    }

    function reset(form) {
        Array.prototype.forEach.call(form.elements, function (el) {
            if (!el.name || el.matches(SKIP)) return;
            if (el.type === 'checkbox') el.checked = false;
            else if (el.type === 'radio') el.checked = el.value === offOf(el);
            else if (el.tagName === 'SELECT') {
                var off = offOf(el);
                var idx = Array.prototype.findIndex.call(el.options, function (o) { return o.value === off; });
                el.selectedIndex = idx >= 0 ? idx : 0;
            } else el.value = offOf(el);
        });
    }

    // Back/Forward restores an htmx snapshot whose controls show whatever the DOM was when it was saved;
    // the URL is the truth, so put the URL's values back.
    function syncFromUrl(form) {
        var params = new URLSearchParams(window.location.search);
        var groupMap = groups(form);
        Object.keys(groupMap).forEach(function (name) {
            var values = params.getAll(name);
            groupMap[name].forEach(function (el) {
                if (el.type === 'checkbox' || el.type === 'radio') el.checked = values.indexOf(el.value) >= 0;
                else if (el.tagName === 'SELECT') {
                    Array.prototype.forEach.call(el.options, function (o) { o.selected = values.indexOf(o.value) >= 0; });
                    if (!el.multiple && values.length === 0) el.value = offOf(el);
                } else el.value = values.length ? values[0] : offOf(el);
            });
        });
    }

    function bind(root) {
        var scope = root && root.querySelectorAll ? root : document;
        var forms = Array.prototype.slice.call(scope.querySelectorAll('form[data-filters-form]'));
        if (scope.matches && scope.matches('form[data-filters-form]')) forms.push(scope);
        forms.forEach(function (form) {
            // Snapshot only: the server rendered the count and the Clear button, and its notion of
            // "active" may differ from the controls' (a default that is not "off").
            if (!applied.has(form)) applied.set(form, serialize(form));
        });
    }

    // ---- events (delegated, so a form that arrives later needs no binding) ----------------------
    document.addEventListener('input', function (event) {
        var form = formOf(event.target);
        if (!form || !event.target.matches(TEXTUAL)) return;
        refresh(form);
        clearTimeout(timers.get(form));
        timers.set(form, setTimeout(function () { apply(form, false); }, DELAY_MS));
    });

    document.addEventListener('change', function (event) {
        var form = formOf(event.target);
        if (form) apply(form, false);
    });

    document.addEventListener('submit', function (event) {
        var form = formOf(event.target);
        if (!form || !window.htmx) return; // no htmx: let the browser submit the GET itself
        event.preventDefault();
        // Enter in a text field fires `change` first (already applied), then `submit`: send once.
        apply(form, false);
    });

    document.addEventListener('click', function (event) {
        var btn = event.target.closest ? event.target.closest('[data-filters-clear]') : null;
        var form = btn && formOf(btn);
        if (!form) return;
        reset(form);
        apply(form, true);
    });

    // The request: page 1, and the table's current sort/cols/size from the URL.
    document.addEventListener('htmx:configRequest', function (event) {
        var form = event.detail && formOf(event.detail.elt);
        if (!form || event.detail.elt !== form) return;
        var p = event.detail.parameters;
        var formData = typeof p.delete === 'function' && typeof p.append === 'function';
        function drop(name) { if (formData) p.delete(name); else delete p[name]; }
        function put(name, values) {
            drop(name);
            values.forEach(function (v) {
                if (formData) p.append(name, v);
            });
            if (!formData) p[name] = values.length > 1 ? values : values[0];
        }
        drop('page');
        var keepAttr = form.getAttribute('data-filters-keep');
        var keep = keepAttr === null ? DEFAULT_KEEP : keepAttr.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        var current = new URLSearchParams(window.location.search);
        keep.forEach(function (name) {
            var values = current.getAll(name);
            if (values.length) put(name, values);
        });
    });

    document.addEventListener('htmx:historyRestore', function () {
        document.querySelectorAll('form[data-filters-form]').forEach(function (form) {
            syncFromUrl(form);
            applied.set(form, serialize(form));
            refresh(form);
        });
    });

    function clearFormTimer(form) {
        if (!timers.has(form)) return;
        clearTimeout(timers.get(form));
        timers.delete(form);
    }
    document.addEventListener('htmx:beforeCleanupElement', function (event) {
        var el = (event.detail && event.detail.elt) || event.target;
        if (!el) return;
        if (el.matches && el.matches('form[data-filters-form]')) clearFormTimer(el);
        if (el.querySelectorAll) el.querySelectorAll('form[data-filters-form]').forEach(clearFormTimer);
    });

    // ---- keyboard: `f` ---------------------------------------------------------------------------
    function toggleFilters() {
        var forms = Array.prototype.filter.call(document.querySelectorAll('form[data-filters-form]'), function (form) {
            var section = form.closest('[data-panel]');
            return section && section.getClientRects().length > 0;
        });
        var section = forms.length ? forms[0].closest('[data-panel]') : null;
        var btn = section && section.querySelector('[data-panel-toggle]');
        if (!btn) return false;
        btn.click();
        if (btn.getAttribute('aria-expanded') === 'true') {
            var first = forms[0].querySelector('input:not([type=hidden]), select, textarea');
            if (first) first.focus({ preventScroll: true });
        } else {
            btn.focus({ preventScroll: true });
        }
        return true;
    }

    if (window.keymap) {
        window.keymap.register({
            id: 'filters.toggle', scope: 'table', keys: ['f'], label: 'Toggle the filter panel',
            handler: function (event) { if (toggleFilters()) event.preventDefault(); }
        });
    }

    if (window.htmx) {
        window.htmx.onLoad(function (el) { bind(el); });
    } else if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { bind(document); });
    } else {
        bind(document);
    }
})();
