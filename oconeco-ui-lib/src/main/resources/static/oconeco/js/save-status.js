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
 * found. For each htmx request whose element sits inside `[data-autosave]`:
 *   request starts      -> Saving…          (data-state="saving")
 *   2xx / 3xx           -> Saved ✓           (data-state="saved"; back to empty after 3s, `data-save-status-hide="ms"`)
 *   HTTP 422 / 400      -> Not saved         (the field itself shows the validation message; no Retry, resending the
 *                                             same value would fail the same way)
 *   other error, network error or timeout -> Save failed — Retry  (data-state="failed"; Retry replays the request)
 * Several fields may share one wrapper: "Saved" shows only when no request of that wrapper is still running, and a
 * later success of one field never hides the failure of another (the failure stays until that field saves again).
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

    // Per-wrapper bookkeeping, keyed by the wrapper's id (the wrapper itself is usually swapped out on success):
    // how many requests are running, and the latest unresolved failure per field key (name, else id).
    var regions = new Map();
    function region(wrapper) {
        var key = wrapper.id || wrapper;
        var r = regions.get(key);
        if (!r) { r = { count: 0, failures: new Map() }; regions.set(key, r); }
        return r;
    }

    var VERBS = ['get', 'post', 'put', 'patch', 'delete'];
    function currentWrapper(wrapper) {
        return wrapper.isConnected ? wrapper : (wrapper.id ? document.getElementById(wrapper.id) : null);
    }
    // The live field for a failure's key inside the wrapper as it is now (the old input is detached after an outerHTML swap).
    function findField(w, key) {
        if (!key) return null;
        if (w.id === key) return w;
        var q = '[name="' + CSS.escape(key) + '"],[id="' + CSS.escape(key) + '"]';
        return w.querySelector(q);
    }
    function sendsTo(el, path) {
        return VERBS.some(function (v) { return el.getAttribute('hx-' + v) === path || el.getAttribute('data-hx-' + v) === path; });
    }
    // Drop failures that no longer belong to the page: the field is gone, or the wrapper id now holds a different
    // record (its field does not send to the failed request's path).
    function prune(wrapper, r) {
        var w = currentWrapper(wrapper);
        r.failures.forEach(function (f, key) {
            var el = w && findField(w, key);
            if (!el || !sendsTo(el, f.cfg.path)) r.failures.delete(key);
        });
    }
    function release(wrapper, r) {
        if (r.count === 0 && r.failures.size === 0 && regions.get(wrapper.id || wrapper) === r) regions.delete(wrapper.id || wrapper);
    }

    // One status per wrapper, derived from all of its requests: Saving while any is running; else the most recent
    // unresolved failure (a later success of a different field never hides it); else Saved (idle when `quiet`).
    function render(wrapper, r, quiet) {
        prune(wrapper, r);
        var s = currentSlot(wrapper);
        if (s) {
            var last = null;
            r.failures.forEach(function (f) { last = f; });
            if (r.count > 0) set(s, 'saving');
            else if (!last) set(s, quiet ? 'idle' : 'saved');
            else if (last.invalid) set(s, 'invalid');
            else set(s, 'failed', { onRetry: function () { retry(wrapper, last); } });
        }
        release(wrapper, r);
    }

    document.addEventListener('htmx:beforeRequest', function (e) {
        var d = e.detail || {};
        var elt = d.elt;
        var wrapper = wrapperOf(elt);
        if (!wrapper || e.defaultPrevented) return;
        wrapper.setAttribute('data-no-error-card', '');
        var r = region(wrapper);
        var field = elt.name || elt.id || '';
        var replaced = r.failures.get(field);
        r.count++;
        r.failures.delete(field); // this request replaces that field's earlier failure (Retry, or a new edit)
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
            r.count = Math.max(0, r.count - 1);
            var status = dd.xhr ? dd.xhr.status : 0;
            if (!dd.successful) {
                var cfg = dd.requestConfig || d.requestConfig || {};
                r.failures.set(field, { key: field, elt: elt, cfg: cfg, invalid: status === 422 || status === 400 });
            }
            render(wrapper, r);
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
            r.count = Math.max(0, r.count - 1);
            if (replaced) r.failures.set(field, replaced);
            render(wrapper, r, true);
        });
    });

    document.addEventListener('htmx:afterRequest', function (e) {
        var f = e.detail && pending.get(e.detail.xhr);
        if (f) f(e.detail);
    });

    // Retry replays the failed request from the field's replacement input when the swap detached the old one, so the
    // new request is keyed (and its failure cleared) under the same field.
    function retry(wrapper, f) {
        var cfg = f.cfg;
        if (!global.htmx || !cfg.path) return;
        var w = currentWrapper(wrapper);
        var source = f.elt.isConnected ? f.elt : ((w && findField(w, f.key)) || w || f.elt);
        global.htmx.ajax(cfg.verb || 'get', cfg.path, {
            source: source,
            // without a target htmx reads the source's own hx-target, which is what a replacement input needs
            target: (cfg.target && cfg.target.isConnected) ? cfg.target : (source === f.elt ? source : undefined),
            values: cfg.parameters
        });
    }

    // Forget regions whose wrapper left the page (nothing running) and failures that no longer match their field.
    function sweep() {
        regions.forEach(function (r, key) {
            var w = typeof key === 'string' ? document.getElementById(key) : (key.isConnected ? key : null);
            if (!w && r.count === 0) { regions.delete(key); return; }
            if (w) { prune(w, r); release(w, r); }
        });
    }
    document.addEventListener('htmx:load', sweep);

    document.addEventListener('htmx:beforeCleanupElement', function (e) {
        var s = e.target && e.target.querySelector ? e.target.querySelector('[data-save-status]') : null;
        if (s) clearTimeout(timers.get(s));
    });

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mark(document); });
    else mark(document);
    document.addEventListener('htmx:load', function (e) { mark(e.target); });

    global.saveStatus = { set: set };
})(window);
