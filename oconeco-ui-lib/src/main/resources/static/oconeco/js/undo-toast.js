/**
 * Issue #1234: bridges two forum-detail `HX-Trigger` response headers to the existing
 * window.toast API (global like job-toast.js, since any future delete/bulk action can reuse the
 * same contract):
 *
 *   - `undo-toast` ({message, undoUrl, undoVals, target}) -- shown right after a reversible
 *     delete (remove member / unlink topic / detach corpus). Its Undo button POSTs undoUrl with
 *     undoVals as the form body and swaps the response into the element matching `target`
 *     (outerHTML, same as every other mini-table mutate endpoint). No change ledger backs this
 *     (docs/design/oconeco-ui-policy.md section 6's edit_event table doesn't exist yet) -- the
 *     server endpoint IS the undo, re-applying the inverse action under its own permission check.
 *   - `toast` ({message, variant}) -- a plain one-shot toast with no action, used for the
 *     no-op/denied outcomes an Undo click itself can produce ("already a member", "no
 *     permission").
 *
 * A plain `fetch`, not `htmx.ajax`: the response can be a 403 (permission denied) or carry a
 * warning `toast` trigger with nothing to swap, and this reads status + headers directly rather
 * than relying on htmx's own non-2xx swap/trigger handling.
 */
(function() {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocUndoToastLoaded) return;
    window.__ocUndoToastLoaded = true;

    function csrfHeaders() {
        const tokenEl = document.querySelector('meta[name="_csrf"]');
        const headerEl = document.querySelector('meta[name="_csrf_header"]');
        const headers = { 'Content-Type': 'application/x-www-form-urlencoded', 'HX-Request': 'true' };
        if (tokenEl && headerEl) {
            headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        }
        return headers;
    }

    function dispatchToast(detail) {
        if (!window.toast || !detail || !detail.message) return;
        const variant = window.toast[detail.variant] ? detail.variant : 'info';
        window.toast[variant](detail.message);
    }

    function performUndo(undoUrl, undoVals, target) {
        const body = new URLSearchParams(undoVals || {});
        fetch(undoUrl, {
            method: 'POST',
            headers: csrfHeaders(),
            body: body.toString()
        }).then(function(response) {
            const trigger = response.headers.get('HX-Trigger');
            if (trigger) {
                try {
                    const payload = JSON.parse(trigger);
                    if (payload.toast) dispatchToast(payload.toast);
                } catch (e) {
                    // Malformed/unexpected header -- nothing to show, nothing to crash on.
                }
            }
            // The forum itself having been deleted since the toast was shown (rare, but possible)
            // makes the restore endpoint return `redirect:htmx:/forums`, which Spring sends as a
            // 200 with an `HX-Redirect` header and an empty body -- a plain `fetch` never follows
            // that header, so without this check the empty body would otherwise wipe the card via
            // an outerHTML assignment of "".
            const redirectTo = response.headers.get('HX-Redirect');
            if (redirectTo) {
                window.location.href = redirectTo;
                return;
            }
            return response.text().then(function(html) {
                if (!response.ok || !html) return;
                const el = target ? document.querySelector(target) : null;
                if (!el) return;
                if (window.htmx && typeof window.htmx.trigger === 'function') {
                    window.htmx.trigger(el, 'htmx:beforeCleanupElement');
                } else {
                    el.dispatchEvent(new CustomEvent('htmx:beforeCleanupElement', { bubbles: true }));
                }
                el.outerHTML = html;
                // outerHTML assignment bypasses htmx's own swap path, so a plain DOM write never
                // wires up the replacement's hx-* attributes (remove buttons, role selects,
                // search/sort/paging) -- htmx.process() re-scans it the same way htmx.ajax would.
                const replaced = target ? document.querySelector(target) : null;
                if (replaced && window.htmx) window.htmx.process(replaced);
            });
        }).catch(function() {
            if (window.toast) window.toast.error('Could not undo -- try again.');
        });
    }

    document.body.addEventListener('undo-toast', function(event) {
        if (!window.toast) return;
        const detail = event.detail || {};
        if (!detail.message || !detail.undoUrl) return;
        window.toast.show(detail.message, 'success', 10000, {
            label: 'Undo',
            onClick: function() {
                performUndo(detail.undoUrl, detail.undoVals, detail.target);
            }
        });
    });

    document.body.addEventListener('toast', function(event) {
        dispatchToast(event.detail);
    });
})();
