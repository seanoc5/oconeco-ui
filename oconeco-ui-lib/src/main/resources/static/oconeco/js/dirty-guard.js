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
 * Cleared cleanly on submit: a native submit marks the form as submitting, and the submit's own `beforeunload`
 * (which the browser raises when it starts that navigation) uses the mark up: no warning for that one, and the mark
 * is gone. So if the user then presses Stop and leaves without typing again, the next leave warns (issue #428).
 * Forms that submit into another tab or frame (`target`, `formtarget`) are never marked. When that navigation really
 * happens (`pagehide`) the form is remembered as sent; if the browser later brings the page back from its cache
 * (`pageshow`, from the back/forward cache or a history reload that restores the typed values) the form is
 * re-baselined to the restored values, so Back after a save does not warn about edits that were already sent.
 * Known limit of that: the page cannot see the server's answer to a native submit, so a submit that the server
 * rejected with an error page counts as saved too, and Back to the stale form will not warn. A server that
 * needs the guard there sets `data-dirty-start` on the error form it sends back (below). An htmx submit (`hx-post` and friends)
 * snapshots the form on `htmx:beforeRequest`, i.e. exactly what is being sent. While the request runs the form is
 * dirty only if it now differs from that snapshot (text typed during a slow save still warns). When the request
 * succeeds the snapshot becomes the baseline, so anything typed meanwhile stays dirty; when nothing was typed (or the
 * response replaced the form's content) the form is simply clean. When it fails the old baseline is kept.
 *
 * Known limit: a form the server sends back with errors as a normal 200 page counts as clean, because the values it
 * is first shown with are the baseline. A server that wants such a form guarded sets `data-dirty-start` on it:
 * it then counts as dirty from the start, until it is saved (htmx success) or `dirtyGuard.markClean(form)` is called.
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
    var inflight = new WeakMap();   // form -> snapshot of what the running htmx request sent
    var edited = new WeakSet();     // forms touched (input/change) while their htmx request runs
    var departing = new WeakSet();  // native submit whose navigation started (beforeunload ran); not yet known to have happened
    var left = new WeakSet();       // native submit whose page really went away (pagehide); a cache restore brings it back
    var STORE = 'oconeco.dirtyGuard.sent:';
    var START_DIRTY = '\u0000start-dirty'; // baseline that no real snapshot equals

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
        forms.forEach(function (f) {
            if (baseline.has(f)) return;
            baseline.set(f, f.hasAttribute('data-dirty-start') ? START_DIRTY : snapshot(f));
            sync(f);
        });
    }

    function isDirty(form) {
        if (!baseline.has(form)) baseline.set(form, form.hasAttribute('data-dirty-start') ? START_DIRTY : snapshot(form));
        if (inflight.has(form)) return snapshot(form) !== inflight.get(form);
        return snapshot(form) !== baseline.get(form);
    }

    function dirtyForms() {
        return Array.prototype.filter.call(document.querySelectorAll(SEL), function (f) {
            if (submitting.has(f) && !inflight.has(f)) return false; // native submit: the page is on its way out
            return isDirty(f);
        });
    }

    function sync(form) {
        if (isDirty(form)) form.setAttribute('data-dirty', 'true'); else form.removeAttribute('data-dirty');
    }

    function markClean(form) {
        baseline.set(form, snapshot(form));
        submitting.delete(form);
        departing.delete(form);
        left.delete(form);
        inflight.delete(form);
        edited.delete(form);
        form.removeAttribute('data-dirty');
    }

    function guardedAncestor(el) { return el && el.closest ? el.closest(SEL) : null; }

    ['input', 'change'].forEach(function (type) {
        document.addEventListener(type, function (e) {
            var f = guardedAncestor(e.target);
            if (!f) return;
            if (inflight.has(f)) edited.add(f);
            else { submitting.delete(f); departing.delete(f); } // native submit that never left: the user is editing again
            sync(f);
        });
    });
    document.addEventListener('reset', function (e) {
        var f = guardedAncestor(e.target);
        if (f) setTimeout(function () { sync(f); }, 0);
    });
    // Does a submit target navigate this very page? _top / _parent do when there is no frame above us.
    function targetsThisPage(t) {
        if (t === '_self') return true;
        if (t === '_top') return global.top === global;
        if (t === '_parent') return global.parent === global;
        return !!global.name && t === String(global.name).toLowerCase(); // named browsing context that is this window
    }
    document.addEventListener('submit', function (e) {
        // Bubble phase: form-validate.js stops an invalid submit in the capture phase, so it never lands here.
        var f = guardedAncestor(e.target);
        if (!f || e.defaultPrevented) return;
        // Attributes, not properties: a field named "target" shadows the property. A submitter's formtarget (even
        // "_self") overrides the form's target; an empty formtarget counts as absent.
        var ft = e.submitter && e.submitter.getAttribute('formtarget');
        var target = String(ft || f.getAttribute('target') || '').trim().toLowerCase();
        if (target && !targetsThisPage(target)) return; // result opens elsewhere: this page stays, so it is not "on its way out"
        submitting.add(f);
    });

    function guardedForms() { return Array.prototype.slice.call(document.querySelectorAll(SEL)); }
    function formKey(f) { return f.getAttribute('id') || String(guardedForms().indexOf(f)); }
    function storeKey() { return STORE + location.pathname + location.search; }
    function store(fn) { try { return fn(global.sessionStorage); } catch (err) { return null; } }

    // The page really went away after a native submit (pagehide does not fire for a stopped one). Remember which
    // forms were sent, in memory for a back/forward-cache restore and in sessionStorage for a history reload.
    global.addEventListener('pagehide', function () {
        var keys = guardedForms().filter(function (f) { return departing.has(f); }).map(formKey);
        guardedForms().forEach(function (f) { if (departing.has(f)) { departing.delete(f); left.add(f); } });
        if (keys.length) store(function (s) { s.setItem(storeKey(), JSON.stringify(keys)); });
    });

    // Back or Forward brought the page back. A form whose submit went through is re-baselined to the values the
    // browser restored (they were sent); other forms just drop any stale submitting mark. Forms with a running
    // htmx request keep their state.
    global.addEventListener('pageshow', function (e) {
        var keys = [];
        var raw = store(function (s) { var v = s.getItem(storeKey()); s.removeItem(storeKey()); return v; });
        try { keys = raw ? JSON.parse(raw) : []; } catch (err) { keys = []; }
        var nav = global.performance && global.performance.getEntriesByType && global.performance.getEntriesByType('navigation')[0];
        var fromHistory = !!(e.persisted || (nav && nav.type === 'back_forward'));
        guardedForms().forEach(function (f) {
            if (inflight.has(f)) return;
            var sent = fromHistory && (left.has(f) || keys.indexOf(formKey(f)) >= 0);
            submitting.delete(f);
            departing.delete(f);
            left.delete(f);
            if (sent) markClean(f); else sync(f);
        });
    });

    document.addEventListener('htmx:beforeRequest', function (e) {
        var d = e.detail || {};
        var form = guardedAncestor(d.elt);
        if (form && d.elt === form) {
            var hadSubmitting = submitting.has(form), hadInflight = inflight.has(form);
            var prevSent = inflight.get(form), prevEdited = edited.has(form);
            submitting.add(form);
            inflight.set(form, snapshot(form));
            edited.delete(form);
            // A later listener may cancel the request with preventDefault(); htmx then sends nothing and fires no
            // afterRequest, so the snapshot would never be cleared and the form would be compared with values that
            // were never sent (reading clean). Undo it once every listener has run (same trick as save-status.js).
            Promise.resolve().then(function () {
                if (!e.defaultPrevented) return;
                if (!hadSubmitting) submitting.delete(form);
                if (hadInflight) inflight.set(form, prevSent); else inflight.delete(form);
                if (prevEdited) edited.add(form);
                if (form.isConnected) sync(form);
            });
            return;
        }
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
        var sent = inflight.get(form);
        var typedMeanwhile = edited.has(form);
        if (d.successful) {
            if (sent !== undefined && typedMeanwhile) {
                // What was sent is saved; anything typed since is not.
                markClean(form);
                baseline.set(form, sent);
                sync(form);
            } else markClean(form);
        } else {
            submitting.delete(form);
            inflight.delete(form);
            edited.delete(form);
            sync(form);
        }
    });

    global.addEventListener('beforeunload', function (e) {
        var dirty = dirtyForms().length > 0;
        // The submit's own beforeunload is the one this mark was for: use it up, so a Stop followed by leaving
        // warns again. If another form made the browser ask, we cannot tell whether the user left, so do not
        // count those forms as sent.
        guardedForms().forEach(function (f) {
            departing.delete(f);
            if (submitting.has(f) && !inflight.has(f)) {
                submitting.delete(f);
                if (!dirty) departing.add(f);
            }
        });
        if (dirty) {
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
