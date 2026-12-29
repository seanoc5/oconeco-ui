/**
 * Dirty-form leave guard (oconeco-ui#262, UI policy section 6 "Forms and autosave certainty").
 *
 * Opt in with `<form data-dirty-guard>` (optionally `data-dirty-guard="Your own warning text"`). When the user has
 * changed a guarded form and tries to leave, the browser's leave prompt appears (`beforeunload`: closing the tab,
 * reload, a normal link or a back button that reloads the page). A boosted htmx link click (`hx-boost`, which never
 * unloads the page) asks once with `window.confirm`, the single sanctioned confirm because the data would
 * otherwise be lost without a way back (undo needs a saved edit; policy P6). Browser Back/Forward through the
 * history cache cannot be intercepted.
 *
 * Dirty means "differs from the values when the form was first shown": typing something and then typing it back
 * is clean again. Controls marked `data-dirty-ignore` (search boxes, autosaved fields) never count.
 *
 * Cleared cleanly on submit: a native submit marks the form as submitting; an htmx submit (`hx-post` and friends)
 * does so on `htmx:beforeRequest`, goes back to guarded if the request fails, and takes a fresh baseline when it
 * succeeds (so the form is clean after a save that stays on the page).
 *
 * API: window.dirtyGuard = { isDirty(form), anyDirty(), markClean(form) } (markClean re-baselines, e.g. after a
 * successful hand-written fetch). The form carries `data-dirty="true"` while dirty, for styling and tests.
 */
(function (global) {
    'use strict';
    if (global.dirtyGuard) return;

    var SEL = 'form[data-dirty-guard]';
    var DEFAULT_MESSAGE = 'You have unsaved changes. Leave without saving?';
    var baseline = new WeakMap();
    var submitting = new WeakSet();

    function snapshot(form) {
        var parts = [];
        Array.prototype.forEach.call(form.elements, function (el) {
            if (!el.name || el.disabled || el.hasAttribute('data-dirty-ignore') || el.closest('[data-dirty-ignore]')) return;
            var t = el.type;
            if (t === 'submit' || t === 'button' || t === 'reset' || t === 'file') return;
            if (t === 'checkbox' || t === 'radio') parts.push([el.name, el.value, el.checked]);
            else if (t === 'select-multiple') parts.push([el.name, Array.prototype.filter.call(el.options, function (o) { return o.selected; }).map(function (o) { return o.value; })]);
            else parts.push([el.name, el.value]);
        });
        return JSON.stringify(parts);
    }

    function init(root) {
        var forms = (root.matches && root.matches(SEL)) ? [root] : [];
        forms = forms.concat(Array.prototype.slice.call((root.querySelectorAll ? root : document).querySelectorAll(SEL)));
        forms.forEach(function (f) { if (!baseline.has(f)) baseline.set(f, snapshot(f)); });
    }

    function isDirty(form) {
        if (!baseline.has(form)) baseline.set(form, snapshot(form));
        return snapshot(form) !== baseline.get(form);
    }

    function dirtyForms() {
        return Array.prototype.filter.call(document.querySelectorAll(SEL), function (f) {
            return !submitting.has(f) && isDirty(f);
        });
    }

    function sync(form) {
        if (isDirty(form)) form.setAttribute('data-dirty', 'true'); else form.removeAttribute('data-dirty');
    }

    function markClean(form) {
        baseline.set(form, snapshot(form));
        submitting.delete(form);
        form.removeAttribute('data-dirty');
    }

    function guardedAncestor(el) { return el && el.closest ? el.closest(SEL) : null; }

    ['input', 'change'].forEach(function (type) {
        document.addEventListener(type, function (e) { var f = guardedAncestor(e.target); if (f) sync(f); });
    });
    document.addEventListener('reset', function (e) {
        var f = guardedAncestor(e.target);
        if (f) setTimeout(function () { sync(f); }, 0);
    });
    document.addEventListener('submit', function (e) {
        // Bubble phase: form-validate.js stops an invalid submit in the capture phase, so it never lands here.
        var f = guardedAncestor(e.target);
        if (f && !e.defaultPrevented) submitting.add(f);
    });

    document.addEventListener('htmx:beforeRequest', function (e) {
        var d = e.detail || {};
        var form = guardedAncestor(d.elt);
        if (form && d.elt === form) { submitting.add(form); return; }
        var boosted = d.boosted || (d.requestConfig && d.requestConfig.boosted);
        if (boosted && !form) {
            var dirty = dirtyForms();
            if (dirty.length && !global.confirm(dirty[0].getAttribute('data-dirty-guard') || DEFAULT_MESSAGE)) e.preventDefault();
        }
    });
    document.addEventListener('htmx:afterRequest', function (e) {
        var d = e.detail || {};
        var form = d.elt && d.elt.tagName === 'FORM' ? guardedAncestor(d.elt) : null;
        if (!form || !form.isConnected) return;
        if (d.successful) markClean(form); else submitting.delete(form);
    });

    global.addEventListener('beforeunload', function (e) {
        if (dirtyForms().length) {
            e.preventDefault();
            e.returnValue = '';
            return '';
        }
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(document); });
    else init(document);
    document.addEventListener('htmx:load', function (e) { init(e.target); });

    global.dirtyGuard = {
        isDirty: isDirty,
        anyDirty: function () { return dirtyForms().length > 0; },
        markClean: markClean
    };
})(window);
