/**
 * Page-wide request notice (oconeco-ui#417): one calm banner when a background request fails, so a
 * page with no error handling of its own no longer fails silently.
 *
 *   - Network failure ("Can't reach the server"): an htmx request that gets no answer (`htmx:sendError`,
 *     `htmx:timeout`) or a `fetch` that rejects. Clears itself on the next HTTP response of any kind
 *     (an answer, even a 500, proves the server is reachable), or with the close button.
 *   - 401 ("You're signed out" + Sign in link): stays until closed or the page reloads (even if a network notice shows over it for a while), since a
 *     public endpoint answering 200 does not mean the session came back.
 *
 * It only observes. htmx events are listened to on `document`; `window.fetch` is wrapped so the caller
 * gets the very same promise, response and error as before. Only same-origin requests count, and a
 * request cancelled on purpose (htmx abort, `AbortController`, leaving the page) is ignored.
 * One notice at a time (the newest failure replaces the one shown); a notice you closed stays closed
 * until it clears, so a polling request does not bring it back every few seconds. It is a
 * `role="status"` live region (polite): announced to screen readers, never a dialog, never focus.
 *
 * Load once in the layout (after htmx, with `css/request-notice.css`). Guarded against double loading.
 *   <script src="/oconeco/js/request-notice.js" defer data-sign-in-href="/login"></script>
 * `data-sign-in-href` defaults to `/login`.
 *
 * Opt out (a component that shows its own error):
 *   - htmx: `data-no-request-notice` on the trigger, its target or any ancestor.
 *   - fetch: pass `oconecoNotice: false` in the init object: `fetch(url, { oconecoNotice: false })`.
 * API: `window.requestNotice.report('network' | 'auth')`, `.clear()`, `.current()`.
 */
(function (global) {
    'use strict';

    if (global.__ocRequestNoticeLoaded) {
        return;
    }
    global.__ocRequestNoticeLoaded = true;

    var doc = global.document;
    var script = doc.currentScript;
    var SIGN_IN_HREF = (script && script.getAttribute('data-sign-in-href')) || '/login';
    var OPT_OUT_ATTR = 'data-no-request-notice';

    var current = null;      // 'network' | 'auth' | null: the kind on screen (or dismissed)
    var dismissed = false;   // the person closed the current kind; stay quiet until it clears
    var leaving = false;     // the page is unloading: failures now are cancellations, not outages
    var authOn = false;      // a 401 was seen: the signed-out notice outlives a network notice shown over it
    var authDismissed = false; // the person closed the signed-out notice
    var box = null;

    function sameOrigin(url) {
        try {
            return new URL(url, global.location.href).origin === global.location.origin;
        } catch (e) {
            return false;
        }
    }

    // The live region itself is created up front and stays in the page (empty when nothing is wrong):
    // screen readers announce text added to a region they already know, not a region that appears with it.
    function ensureBox() {
        if (box && box.isConnected) {
            return box;
        }
        box = doc.createElement('div');
        box.className = 'oc-request-notice';
        box.setAttribute('role', 'status');
        box.setAttribute('aria-live', 'polite');
        (doc.body || doc.documentElement).appendChild(box);
        return box;
    }

    function render() {
        var el = ensureBox();
        el.textContent = '';
        if (!current || dismissed) {
            return;
        }
        var bar = doc.createElement('div');
        bar.className = 'oc-request-notice__bar';
        bar.setAttribute('data-kind', current);
        var text = doc.createElement('span');
        text.className = 'oc-request-notice__text';
        text.textContent = current === 'auth' ? 'You’re signed out.' : 'Can’t reach the server.';
        bar.appendChild(text);
        if (current === 'auth') {
            var link = doc.createElement('a');
            link.className = 'oc-request-notice__action';
            link.href = SIGN_IN_HREF;
            link.textContent = 'Sign in';
            bar.appendChild(link);
        }
        var close = doc.createElement('button');
        close.type = 'button';
        close.className = 'oc-request-notice__close';
        close.setAttribute('aria-label', 'Dismiss');
        close.textContent = '×';
        close.addEventListener('click', function () {
            dismissed = true;
            if (current === 'auth') {
                authDismissed = true;
            }
            render();
        });
        bar.appendChild(close);
        el.appendChild(bar);
    }

    function report(kind) {
        if (leaving || (kind !== 'network' && kind !== 'auth')) {
            return;
        }
        if (kind === 'auth') {
            authOn = true;
        }
        if (current === kind) {
            return; // already showing (or closed by the person): do not re-announce
        }
        current = kind;
        // A signed-out notice the person closed stays closed when it comes back after a network notice.
        dismissed = kind === 'auth' ? authDismissed : false;
        render();
    }

    function clear() {
        authOn = false;
        authDismissed = false;
        if (!current) {
            return;
        }
        current = null;
        dismissed = false;
        render();
    }

    /** The network is back: end the network notice, and show the signed-out notice again if it is still owed. */
    function endNetwork() {
        if (authOn) {
            current = 'auth';
            dismissed = authDismissed;
            render();
        } else {
            clear();
        }
    }

    /** An HTTP answer arrived: the server is reachable. A 401 reports signed-out; anything else ends a network notice. */
    function answered(status) {
        if (status === 401) {
            report('auth');
        } else if (current === 'network') {
            endNetwork();
        }
    }

    // ---- htmx ------------------------------------------------------------------------------

    function requestPath(detail) {
        var info = detail && (detail.pathInfo || detail.requestConfig);
        return info && (info.finalRequestPath || info.requestPath || info.path) || '';
    }

    function optedOut(detail) {
        var nodes = [detail && detail.elt, detail && detail.target];
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (n && n.closest && n.closest('[' + OPT_OUT_ATTR + ']')) {
                return true;
            }
        }
        return false;
    }

    function watchedHtmx(detail) {
        var path = requestPath(detail);
        return (!path || sameOrigin(path)) && !optedOut(detail);
    }

    doc.addEventListener('htmx:sendError', function (e) {
        if (watchedHtmx(e.detail)) {
            report('network');
        }
    });
    doc.addEventListener('htmx:timeout', function (e) {
        if (watchedHtmx(e.detail)) {
            report('network');
        }
    });
    // htmx:sendAbort / htmx:xhr:abort (hx-sync replace, a cancelled request) are deliberately not listened to.
    doc.addEventListener('htmx:afterRequest', function (e) {
        var xhr = e.detail && e.detail.xhr;
        if (!xhr || !xhr.status || !watchedHtmx(e.detail)) {
            return; // status 0: no answer (network error, timeout or abort), handled above
        }
        answered(xhr.status);
    });

    // ---- fetch -----------------------------------------------------------------------------

    function fetchUrl(input) {
        if (typeof input === 'string') {
            return input;
        }
        return (input && input.url) || String(input);
    }

    if (typeof global.fetch === 'function') {
        var originalFetch = global.fetch;
        global.fetch = function (input, init) {
            var promise = originalFetch.apply(this, arguments);
            var watch = !(init && init.oconecoNotice === false) && sameOrigin(fetchUrl(input));
            if (watch) {
                var signal = (init && init.signal) || (input && input.signal);
                // A derived promise that handles both outcomes: the caller's promise is returned untouched.
                promise.then(function (response) {
                    answered(response.status);
                }, function (error) {
                    var cancelled = (error && error.name === 'AbortError') || (signal && signal.aborted);
                    if (!cancelled) {
                        report('network');
                    }
                });
            }
            return promise;
        };
    }

    // ---- page lifecycle ----------------------------------------------------------------------

    // Leaving the page cancels in-flight requests; some browsers report that as a network error.
    global.addEventListener('pagehide', function () { leaving = true; });
    global.addEventListener('pageshow', function () { leaving = false; });

    if (doc.body) {
        ensureBox();
    } else {
        doc.addEventListener('DOMContentLoaded', ensureBox);
    }

    global.requestNotice = {
        report: report,
        clear: clear,
        current: function () { return current && !dismissed ? current : null; }
    };
})(window);
