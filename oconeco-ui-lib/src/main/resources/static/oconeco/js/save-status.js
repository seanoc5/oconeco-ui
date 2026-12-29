/**
 * Per-field save certainty (oconeco-ui#262, UI policy section 6 "Forms and autosave certainty"): one consistent
 * "Saving…" / "Saved" / "Save failed — Retry" micro-status for edit-in-place regions, so a slow `kdeyoga`
 * round-trip never leaves the user guessing whether a change landed.
 *
 * Markup (see `oconeco/form-kit :: saveStatus(fieldName)`):
 *   <div id="f-name" data-autosave class="ui-field">
 *     <input hx-patch="/x/1/field/name" hx-trigger="change" hx-target="#f-name" hx-swap="outerHTML" ...>
 *     <span data-save-status data-state="idle" role="status" aria-live="polite"></span>
 *   </div>
 * The wrapper MUST have an id: a successful PATCH usually swaps the wrapper out, and the id is how the new slot is
 * found. One field per wrapper when the save replaces the wrapper (hx-swap="outerHTML" on it): the reply replaces a
 * sibling field's typed value anyway. Several fields may share a wrapper only when it stays in place
 * (hx-swap="none", or an hx-target inside the wrapper). Fields that share a wrapper need different `name` values
 * (a re-rendered field is recognised by its name); otherwise give each its own wrapper. For each htmx request whose element sits inside `[data-autosave]`:
 *   request starts      -> Saving…          (data-state="saving")
 *   2xx / 3xx           -> Saved ✓           (data-state="saved"; back to empty after 3s, `data-save-status-hide="ms"`)
 *   HTTP 422 / 400      -> Not saved         (the field itself shows the validation message; no Retry, resending the
 *                                             same value would fail the same way)
 *   other error, network error or timeout -> Save failed — Retry  (data-state="failed"; Retry replays the request)
 * Fields sharing a wrapper that stays in place: "Saved" shows only when no request of that wrapper is still running,
 * and a later success of one field never hides the failure of another (the failure stays until that field saves again).
 * The slot is an `aria-live="polite"` region, so each change is announced once, never as an alert.
 *
 * One error surface: a failed field save is shown here and ONLY here. This script puts `data-no-error-card` on every
 * `[data-autosave]` wrapper so `htmx-resilience.js` (oconeco-ui#264) never adds its panel-level error card for it.
 * That card stays the answer for a whole panel, table or fragment that fails to load.
 *
 * API: window.saveStatus.set(slot, state, { message, onRetry, hideMs }) with state idle|saving|saved|failed|invalid,
 * for saves that do not go through htmx (a fetch you wrote). `onRetry` is called by the Retry button.
 */
(function (global) {
    'use strict';
    if (global.saveStatus) return;

    var HIDE_MS = 3000;
    var timers = new WeakMap();
    var pending = new Map(); // xhr -> finish(), for requests whose status slot is waiting on htmx:afterRequest

    function text(slot, parts) {
        slot.textContent = '';
        parts.forEach(function (p) { slot.appendChild(p); });
    }
    function span(t, hidden) {
        var s = document.createElement('span');
        s.textContent = t;
        if (hidden) s.setAttribute('aria-hidden', 'true');
        return s;
    }

    function set(slot, state, opts) {
        if (!slot) return;
        opts = opts || {};
        clearTimeout(timers.get(slot));
        slot.setAttribute('data-state', state);
        if (state === 'saving') text(slot, [span(opts.message || 'Saving…')]);
        else if (state === 'saved') {
            text(slot, [span('✓', true), span(opts.message || 'Saved')]);
            var ms = opts.hideMs != null ? opts.hideMs : Number(slot.getAttribute('data-save-status-hide')) || HIDE_MS;
            timers.set(slot, setTimeout(function () { set(slot, 'idle'); }, ms));
        } else if (state === 'invalid') text(slot, [span(opts.message || 'Not saved: fix the error above')]);
        else if (state === 'failed') {
            var parts = [span(opts.message || 'Save failed — ')];
            if (opts.onRetry) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'ui-save-status-retry';
                b.textContent = 'Retry';
                b.addEventListener('click', function () { opts.onRetry(); });
                parts.push(b);
            }
            text(slot, parts);
        } else text(slot, []);
    }

    function wrapperOf(el) { return el && el.closest ? el.closest('[data-autosave]') : null; }
    function slotIn(wrapper) { return wrapper && wrapper.querySelector('[data-save-status]'); }

    function mark(root) {
        Array.prototype.forEach.call((root.querySelectorAll ? root : document).querySelectorAll('[data-autosave]'),
            function (w) { w.setAttribute('data-no-error-card', ''); });
    }

    // The slot may be swapped out with its wrapper, so look it up again by the wrapper's id when we finish.
    function currentSlot(wrapper) {
        if (wrapper.isConnected) return slotIn(wrapper);
        return wrapper.id ? slotIn(document.getElementById(wrapper.id)) : null;
    }

    // State lives on the wrapper element itself: how many requests are running, and the unresolved failures keyed by
    // the element that sent the request (never by name or id). A new wrapper under a reused id starts clean.
    var states = new WeakMap();
    function stateOf(wrapper) {
        var st = states.get(wrapper);
        if (!st) { st = { count: 0, failures: new Map() }; states.set(wrapper, st); }
        return st;
    }

    var VERBS = ['get', 'post', 'put', 'patch', 'delete'];
    var VERB_SELECTOR = VERBS.map(function (v) { return '[hx-' + v + '],[data-hx-' + v + ']'; }).join(',');
    function urlOf(el) {
        for (var i = 0; i < VERBS.length; i++) {
            var u = el.getAttribute('hx-' + VERBS[i]) || el.getAttribute('data-hx-' + VERBS[i]);
            if (u) return VERBS[i] + ' ' + u;
        }
        return '';
    }
    // Is `b` the re-rendered copy of `a`? By name, else id, else the request it declares.
    function sameField(a, b) {
        var an = a.getAttribute('name'), bn = b.getAttribute('name');
        if (an || bn) return an === bn;
        if (a.id || b.id) return a.id === b.id;
        return !!urlOf(a) && urlOf(a) === urlOf(b);
    }
    function currentWrapper(wrapper) {
        return wrapper.isConnected ? wrapper : (wrapper.id ? document.getElementById(wrapper.id) : null);
    }

    // Show a finished request's result in the current slot. Wrapper still on the page: Saving while any request runs,
    // else the latest unresolved failure, else Saved. Wrapper swapped out: the new element with the same id shows this
    // request's own result (unless a request of that new element is running). `mine` is this request's failure, if any.
    function render(wrapper, st, mine, quiet) {
        var w = currentWrapper(wrapper);
        var s = slotIn(w);
        if (!s) return;
        var inPlace = w === wrapper;
        if ((inPlace ? st : stateOf(w)).count > 0) { set(s, 'saving'); return; }
        var last = mine || null;
        if (inPlace) st.failures.forEach(function (f) { last = f; });
        if (!last) set(s, quiet ? 'idle' : 'saved');
        else if (last.invalid) set(s, 'invalid');
        else set(s, 'failed', { onRetry: function () { retry(wrapper, last); } });
    }

    document.addEventListener('htmx:beforeRequest', function (e) {
        var d = e.detail || {};
        var elt = d.elt;
        var wrapper = wrapperOf(elt);
        if (!wrapper || e.defaultPrevented) return;
        wrapper.setAttribute('data-no-error-card', '');
        var st = stateOf(wrapper);
        var replaced = st.failures.get(elt);
        st.count++;
        st.failures.delete(elt); // this request replaces that element's earlier failure (Retry, or a new edit)
        // A swap may have replaced the field that failed with a fresh one: that failure belongs to this field too.
        st.failures.forEach(function (f, key) { if (!key.isConnected && sameField(key, elt)) st.failures.delete(key); });
        set(slotIn(wrapper), 'saving');
        // Finish exactly once. The event normally bubbles to the document, but when the swap has already detached
        // `elt` htmx may fire it elsewhere, so we listen on `elt` directly AND look the request up by its xhr.
        var done = false;
        function onAfter(ev) { finish(ev.detail || {}); }
        function finish(dd) {
            if (done) return;
            done = true;
            pending.delete(d.xhr);
            elt.removeEventListener('htmx:afterRequest', onAfter);
            st.count = Math.max(0, st.count - 1);
            var mine = null;
            if (!dd.successful) {
                var status = dd.xhr ? dd.xhr.status : 0;
                mine = { elt: elt, cfg: dd.requestConfig || d.requestConfig || {}, invalid: status === 422 || status === 400 };
                st.failures.set(elt, mine);
            }
            render(wrapper, st, mine);
        }
        pending.set(d.xhr, finish);
        elt.addEventListener('htmx:afterRequest', onAfter);
        // A later listener may cancel the request with preventDefault(); htmx then sends nothing and fires no
        // afterRequest, so undo our count (and restore the failure we cleared) once every listener has run.
        Promise.resolve().then(function () {
            if (!e.defaultPrevented || done) return;
            done = true;
            pending.delete(d.xhr);
            elt.removeEventListener('htmx:afterRequest', onAfter);
            st.count = Math.max(0, st.count - 1);
            if (replaced) st.failures.set(elt, replaced);
            render(wrapper, st, null, true);
        });
    });

    document.addEventListener('htmx:afterRequest', function (e) {
        var f = e.detail && pending.get(e.detail.xhr);
        if (f) f(e.detail);
    });

    // Retry replays the failed request from the original element while it is on the page, else from the field of the
    // replacement wrapper, so the new request is keyed (and its failure cleared) under the element that is there now.
    function retry(wrapper, f) {
        var cfg = f.cfg;
        if (!global.htmx || !cfg.path) return;
        var w = currentWrapper(wrapper);
        var source = f.elt;
        if (!source.isConnected && w) {
            source = Array.prototype.filter.call(w.querySelectorAll(VERB_SELECTOR), function (el) { return sameField(f.elt, el); })[0] || w;
            // hand the failure over to the element that resends it, so its beforeRequest clears (or restores) it
            var st = stateOf(w);
            st.failures.delete(f.elt);
            st.failures.set(source, f);
        }
        global.htmx.ajax(cfg.verb || 'get', cfg.path, {
            source: source,
            // without a target htmx reads the source's own hx-target, which is what a replacement input needs
            target: (cfg.target && cfg.target.isConnected) ? cfg.target : (source === f.elt ? source : undefined),
            values: cfg.parameters
        });
    }

    document.addEventListener('htmx:beforeCleanupElement', function (e) {
        var s = e.target && e.target.querySelector ? e.target.querySelector('[data-save-status]') : null;
        if (s) clearTimeout(timers.get(s));
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mark(document); });
    else mark(document);
    document.addEventListener('htmx:load', function (e) { mark(e.target); });

    global.saveStatus = { set: set };
})(window);
