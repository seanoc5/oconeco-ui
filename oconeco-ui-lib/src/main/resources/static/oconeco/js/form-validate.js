/**
 * Form validation rhythm (oconeco-ui#262, UI policy section 6 "Forms and autosave certainty").
 *
 * Opt in with `<form data-form-validate>`. One delegated listener set on `document`, so forms swapped in by htmx
 * need no re-init (policy UI-TPL-07). It uses the browser's Constraint Validation API, so `required`, `type=email`,
 * `min`/`max`/`pattern`/`minlength` and `setCustomValidity()` all count, and it adds `novalidate` to the form so the
 * browser's own bubble never competes with ours.
 *
 *   - On blur (`focusout`) a field is validated and its inline error shown directly under it in the bad tone
 *     (`<div class="ui-error text-bad" data-form-error>`); the field gets `aria-invalid="true"` and
 *     `aria-describedby`. While a field shows an error it is re-checked on every `input`, so the message goes away
 *     the moment the value is fixed (no waiting for another blur).
 *   - On submit every field is validated. Invalid: the submit is stopped (htmx's own submit handler never runs
 *     either), the first failing field takes focus, and the summary banner is shown ONLY when two or more fields
 *     fail. One failure gets just its inline message. The banner (`<div data-form-summary hidden>`, see
 *     `oconeco/form-kit :: formSummary()`) lists a jump link per failing field.
 *   - `data-error-message="..."` on a field replaces the browser's wording. A server-rendered `.ui-error`
 *     (Thymeleaf `th:errors`) next to the field is replaced by the client message the first time the field is checked.
 *
 * API: window.formValidate = { validateField(field) -> bool, validateForm(form) -> bool, clear(form), allowsSubmit(form, submitter) -> bool }.
 */
(function (global) {
    'use strict';
    if (global.formValidate) return;

    var FORM = 'form[data-form-validate]';
    var seq = 0;

    // A radio group is ONE field: the first enabled radio stands for the group (every radio of a required group reports
    // invalid, which would otherwise give one error and one banner entry per button).
    function rep(field) {
        if (field.type !== 'radio' || !field.name || !field.form) return field;
        var group = field.form.querySelectorAll('input[type="radio"][name="' + field.name.replace(/"/g, '\\"') + '"]');
        // The first ENABLED radio: a disabled one is not a constraint-validation candidate, so picking it would
        // drop the whole group from validation while the browser's own checkValidity() still fails.
        for (var i = 0; i < group.length; i++) if (!group[i].disabled) return group[i];
        return field;
    }

    function controls(form) {
        return Array.prototype.filter.call(form.elements, function (el) {
            return el.willValidate && el.tagName !== 'BUTTON' && el.type !== 'hidden' && el.type !== 'submit' && rep(el) === el;
        });
    }

    function ensureId(el) {
        if (!el.id) el.id = 'ff-auto-' + (++seq);
        return el.id;
    }

    function errorEl(field, create) {
        var id = ensureId(field) + '-error';
        var el = document.getElementById(id);
        if (!el && create) {
            el = document.createElement('div');
            el.id = id;
            el.className = 'ui-error text-bad';
            el.setAttribute('data-form-error', '');
            var host = (field.type === 'radio' || field.type === 'checkbox') && field.closest('.ui-field, .ui-check');
            if (host) host.appendChild(el); else field.insertAdjacentElement('afterend', el);
        }
        return el;
    }

    function describedBy(field, id, on) {
        var ids = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
        var i = ids.indexOf(id);
        if (on && i < 0) ids.push(id);
        if (!on && i >= 0) ids.splice(i, 1);
        if (ids.length) field.setAttribute('aria-describedby', ids.join(' '));
        else field.removeAttribute('aria-describedby');
    }

    function setError(field, message) {
        // The client message replaces a server-rendered one (same field wrapper) so two texts never stack.
        var wrap = field.closest('.ui-field, .ui-check');
        if (wrap) {
            Array.prototype.forEach.call(wrap.querySelectorAll('.ui-error:not([data-form-error])'), function (n) { n.remove(); });
        }
        var el = errorEl(field, true);
        el.textContent = message;
        field.setAttribute('aria-invalid', 'true');
        describedBy(field, el.id, true);
    }

    function clearError(field) {
        var el = errorEl(field, false);
        if (el) {
            describedBy(field, el.id, false);
            el.remove();
        }
        field.removeAttribute('aria-invalid');
    }

    function validateField(field) {
        field = rep(field);
        if (field.checkValidity()) {
            if (field.hasAttribute('data-form-invalid')) clearError(field);
            field.removeAttribute('data-form-invalid');
            return true;
        }
        field.setAttribute('data-form-invalid', '');
        setError(field, field.getAttribute('data-error-message') || field.validationMessage);
        return false;
    }

    function labelFor(field) {
        var l = field.id && document.querySelector('label[for="' + field.id.replace(/"/g, '\\"') + '"]');
        var text = (l ? l.textContent : field.name || field.id).replace(/[\s*]+$/, '').trim();
        return text;
    }

    function summary(form) { return form.querySelector('[data-form-summary]'); }

    function hideSummary(form) {
        var s = summary(form);
        if (s) { s.hidden = true; s.querySelector('[data-form-summary-list]').textContent = ''; }
    }

    function showSummary(form, failing) {
        var s = summary(form);
        if (!s) return;
        s.querySelector('[data-form-summary-title]').textContent = failing.length + ' fields need attention';
        var list = s.querySelector('[data-form-summary-list]');
        list.textContent = '';
        failing.forEach(function (f) {
            var li = document.createElement('li');
            var a = document.createElement('a');
            a.href = '#' + f.id;
            a.textContent = labelFor(f) + ': ' + (errorEl(f, false) || {}).textContent;
            a.addEventListener('click', function (e) { e.preventDefault(); f.focus(); });
            li.appendChild(a);
            list.appendChild(li);
        });
        s.hidden = false;
    }

    function validateForm(form) {
        var failing = controls(form).filter(function (f) { return !validateField(f); });
        if (failing.length >= 2) showSummary(form, failing); else hideSummary(form);
        if (failing.length) failing[0].focus();
        return failing.length === 0;
    }

    function clear(form) {
        controls(form).forEach(function (f) { clearError(f); f.removeAttribute('data-form-invalid'); });
        hideSummary(form);
    }

    function prepare(root) {
        var forms = (root.matches && root.matches(FORM)) ? [root] : [];
        forms = forms.concat(Array.prototype.slice.call((root.querySelectorAll ? root : document).querySelectorAll(FORM)));
        forms.forEach(function (f) { f.noValidate = true; });
    }

    document.addEventListener('focusout', function (e) {
        var f = e.target;
        // Focus moving to the form's own Save or Reset button: skip, submit validates everything and an error line
        // appearing now could shift the button away from the click.
        var to = e.relatedTarget;
        if (to && to.form && f && to.form === f.form && (to.type === 'submit' || to.type === 'reset')) return;
        if (f && f.form && f.form.matches(FORM) && f.willValidate && f.type !== 'submit' && f.tagName !== 'BUTTON') validateField(f);
    });
    document.addEventListener('input', function (e) {
        var f = e.target;
        if (f && f.hasAttribute && f.type !== 'radio' && f.hasAttribute('data-form-invalid')) validateField(f);
        else if (f && f.type === 'radio' && rep(f).hasAttribute('data-form-invalid')) validateField(f);
    });
    document.addEventListener('change', function (e) {
        var f = e.target;
        if (f && f.type === 'radio' && rep(f).hasAttribute('data-form-invalid')) validateField(f);
    });
    // Capture phase on window, which runs before every document-level capture listener whatever the script load
    // order: an invalid submit is stopped before confirm-dialog.js (oconeco-ui#263) can ask "are you sure?" about a
    // form that is not going to be sent, and before htmx sees it.
    window.addEventListener('submit', function (e) {
        var form = e.target;
        if (!form.matches || !form.matches(FORM)) return;
        // A formnovalidate submitter (e.g. "Save draft") opts out of validation, as in native forms.
        if (e.submitter && e.submitter.formNoValidate) return;
        if (!validateForm(form)) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    document.addEventListener('reset', function (e) {
        if (e.target.matches && e.target.matches(FORM)) clear(e.target);
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { prepare(document); });
    else prepare(document);
    document.addEventListener('htmx:load', function (e) { prepare(e.target); });

    // Click-time hook for scripts that act on a submit button before the submit event exists
    // (confirm-dialog.js asks on click for a button with its own data-oconeco-confirm). Returns true
    // when the caller may go on (not a data-form-validate form, the button has formnovalidate, or the
    // form is valid); returns false after showing the same inline errors, summary and focus as a
    // submit would, so the caller must not ask or submit.
    function allowsSubmit(form, submitter) {
        if (!form || !form.matches || !form.matches(FORM)) return true;
        if (submitter && submitter.formNoValidate) return true;
        return validateForm(form);
    }

    global.formValidate = { validateField: validateField, validateForm: validateForm, clear: clear, allowsSubmit: allowsSubmit };
})(window);
