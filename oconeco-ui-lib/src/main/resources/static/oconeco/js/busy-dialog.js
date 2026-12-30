/**
 * Busy spinner dialog (oconeco-ui): immediate, unmistakable "working" feedback for remote calls
 * (GitHub, LLM/AI, IMAP, Keycloak/Cloudflare, Brave, CorpusMinder, Hamilton, Solr) and blocking
 * server operations where a 3px top bar alone looks like a dead click.
 *
 * Load once in the layout with `css/busy-dialog.css`. Declarative HTML attributes need no per-page JS:
 *
 *   - `data-busy-dialog="Approving & merging PR on GitHub…"` on a `<form>`, `<button type="submit">`
 *     (including `formaction` buttons), `<a href>`, or any `hx-*` element opens the modal spinner
 *     dialog immediately, shows elapsed seconds, notes "Still working…" after 15 s (with a Dismiss
 *     escape hatch), disables the submit button against double-clicks, and closes automatically on
 *     HTMX completion/error or `pageshow` (bfcache).
 *   - `data-busy-detail="…"` adds an optional muted explanation line below the message.
 *   - `data-busy-download="Building workbook…"` on a download `<form>` or `<a>` opens a non-modal
 *     corner working notice instead of a modal dialog (since downloads do not unload the page).
 *
 * Programmatic JS API for `fetch()` callers:
 *   var h = OconecoBusyDialog.open('Loading stage diff…', { detail: '…' });
 *   h.update('Almost done…');
 *   h.close();
 *   await OconecoBusyDialog.track(fetch(...), 'Saving key…');
 */
(function (global) {
    'use strict';
    // Load-once guard (oconeco-ui#335): a swapped <main> re-runs inline scripts; do not stack global listeners.
    if (window.__ocBusyDialogLoaded) return;
    window.__ocBusyDialogLoaded = true;

    var DEFAULT_SLOW_MS = 15000;
    var DEFAULT_DOWNLOAD_MS = 8000;
    var TICK_MS = 1000;

    var active = new Map();        // token -> { message, detail, startedAt, slowMs, allowDismiss, now, disabledEls }
    var dialog = null;
    var titleEl = null;
    var detailEl = null;
    var elapsedEl = null;
    var slowEl = null;
    var dismissBtn = null;
    var tickTimer = null;
    var currentAllowDismiss = false;

    var notice = null;
    var noticeTextEl = null;
    var noticeTimer = null;

    // Remember the most recently clicked submit button so HTMX form submits (where htmx:beforeRequest
    // fires on the <form> rather than the clicked button) can still read per-button data-busy-dialog
    // (e.g. Dispatch vs Rethink, Comment vs Archive).
    var lastClickedSubmitter = null;
    var lastClickedAt = 0;

    function formatSeconds(total) {
        total = Math.max(0, Math.floor(total));
        if (total < 60) { return total + ' s'; }
        var s = total % 60;
        return Math.floor(total / 60) + ' min ' + (s < 10 ? '0' : '') + s + ' s';
    }

    function ensureDialog() {
        if (dialog && dialog.isConnected) return dialog;
        dialog = document.createElement('dialog');
        dialog.className = 'oc-busy-dialog';
        dialog.setAttribute('data-oc-busy-dialog', '');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-busy', 'true');
        dialog.innerHTML =
            '<div class="oc-busy-dialog__row">' +
                '<span class="oc-busy-dialog__spinner" aria-hidden="true"></span>' +
                '<span class="oc-busy-dialog__static-glyph" aria-hidden="true">&#10043;</span>' +
                '<div class="oc-busy-dialog__body">' +
                    '<p class="oc-busy-dialog__title" data-busy-title role="status" aria-live="polite" aria-atomic="true"></p>' +
                    '<p class="oc-busy-dialog__detail" data-busy-detail-text hidden></p>' +
                    '<div class="oc-busy-dialog__meta">' +
                        '<span class="oc-busy-dialog__elapsed" data-busy-elapsed aria-hidden="true">0 s</span>' +
                        '<span class="oc-busy-dialog__slow" data-busy-slow hidden>Still working&hellip;</span>' +
                        '<button type="button" class="oc-busy-dialog__dismiss" data-busy-dismiss hidden>Dismiss</button>' +
                    '</div>' +
                '</div>' +
            '</div>';
        titleEl = dialog.querySelector('[data-busy-title]');
        detailEl = dialog.querySelector('[data-busy-detail-text]');
        elapsedEl = dialog.querySelector('[data-busy-elapsed]');
        slowEl = dialog.querySelector('[data-busy-slow]');
        dismissBtn = dialog.querySelector('[data-busy-dismiss]');

        dialog.addEventListener('cancel', function (e) {
            if (!currentAllowDismiss) {
                e.preventDefault();
                return;
            }
            closeAll();
        });
        dismissBtn.addEventListener('click', function () {
            closeAll();
        });
        document.body.appendChild(dialog);
        return dialog;
    }

    function topEntry() {
        var last = null;
        active.forEach(function (entry) { last = entry; });
        return last;
    }

    function render() {
        var entry = topEntry();
        if (!entry) {
            stopTick();
            if (dialog && dialog.open) {
                try { dialog.close(); } catch (e) { /* already closed */ }
            }
            return;
        }
        var dlg = ensureDialog();
        titleEl.textContent = entry.message || 'Working\u2026';
        if (entry.detail) {
            detailEl.textContent = entry.detail;
            detailEl.hidden = false;
        } else {
            detailEl.textContent = '';
            detailEl.hidden = true;
        }
        var elapsedMs = Math.max(0, entry.now() - entry.startedAt);
        elapsedEl.textContent = formatSeconds(elapsedMs / 1000);
        var isSlow = elapsedMs >= entry.slowMs;
        slowEl.hidden = !isSlow;
        currentAllowDismiss = Boolean(entry.allowDismiss || isSlow);
        dismissBtn.hidden = !currentAllowDismiss;

        if (!dlg.open) {
            try {
                dlg.showModal();
            } catch (e) {
                // Fallback if showModal is unavailable or dialog is already in top layer
                dlg.setAttribute('open', '');
            }
        }
        if (tickTimer === null) {
            tickTimer = setInterval(render, TICK_MS);
        }
    }

    function stopTick() {
        if (tickTimer !== null) {
            clearInterval(tickTimer);
            tickTimer = null;
        }
    }

    function restoreDisabled(entry) {
        if (!entry || !entry.disabledEls) return;
        entry.disabledEls.forEach(function (rec) {
            if (rec.timer) clearTimeout(rec.timer);
            if (rec.didDisable && rec.el) {
                rec.el.disabled = false;
                rec.el.removeAttribute('aria-busy');
            }
        });
        entry.disabledEls = [];
    }

    function disableLater(entry, el) {
        if (!el || typeof el.disabled === 'undefined' || el.disabled) return;
        var rec = { el: el, didDisable: false, timer: null };
        // Defer by one tick so a clicked <button type="submit" name="..." value="..."> is still
        // included in native form submission payload before being disabled against double-clicks.
        rec.timer = setTimeout(function () {
            rec.timer = null;
            if (!active.has(entry.token)) return;
            if (!el.disabled) {
                el.disabled = true;
                el.setAttribute('aria-busy', 'true');
                rec.didDisable = true;
            }
        }, 0);
        entry.disabledEls.push(rec);
    }

    function openWithToken(token, message, options) {
        options = options || {};
        var now = typeof options.now === 'function' ? options.now : Date.now;
        var entry = {
            token: token,
            message: message || 'Working\u2026',
            detail: options.detail || '',
            startedAt: now(),
            slowMs: typeof options.slowMs === 'number' ? options.slowMs : DEFAULT_SLOW_MS,
            allowDismiss: Boolean(options.allowDismiss),
            now: now,
            disabledEls: []
        };
        active.set(token, entry);
        if (options.disableEl) {
            disableLater(entry, options.disableEl);
        }
        render();
        return {
            update: function (nextMessage, nextDetail) {
                if (!active.has(token)) return;
                if (typeof nextMessage === 'string') entry.message = nextMessage;
                if (typeof nextDetail === 'string') entry.detail = nextDetail;
                render();
            },
            close: function () { closeToken(token); },
            isOpen: function () { return active.has(token); }
        };
    }

    function open(message, options) {
        return openWithToken({}, message, options);
    }

    function closeToken(token) {
        var entry = active.get(token);
        if (!entry) return;
        restoreDisabled(entry);
        active.delete(token);
        render();
    }

    function closeAll() {
        Array.from(active.keys()).forEach(function (token) {
            restoreDisabled(active.get(token));
            active.delete(token);
        });
        render();
    }

    function track(promise, message, options) {
        var handle = open(message, options);
        return Promise.resolve(promise).then(
            function (val) { handle.close(); return val; },
            function (err) { handle.close(); throw err; }
        );
    }

    // ---- Non-modal download notice (for file downloads that never unload the page) ----
    function hideDownloadNotice() {
        if (noticeTimer !== null) { clearTimeout(noticeTimer); noticeTimer = null; }
        if (notice) notice.hidden = true;
    }

    function showDownloadNotice(message, options) {
        options = options || {};
        if (!notice || !notice.isConnected) {
            notice = document.createElement('div');
            notice.className = 'oc-busy-notice';
            notice.setAttribute('data-oc-busy-notice', '');
            notice.setAttribute('role', 'status');
            notice.setAttribute('aria-live', 'polite');
            notice.innerHTML =
                '<span class="oc-busy-notice__spinner" aria-hidden="true"></span>' +
                '<span class="oc-busy-notice__text" data-busy-notice-text></span>' +
                '<button type="button" class="oc-busy-notice__dismiss" data-busy-notice-dismiss>Dismiss</button>';
            noticeTextEl = notice.querySelector('[data-busy-notice-text]');
            notice.querySelector('[data-busy-notice-dismiss]').addEventListener('click', hideDownloadNotice);
            document.body.appendChild(notice);
        }
        noticeTextEl.textContent = message || 'Preparing download\u2026';
        notice.hidden = false;
        if (noticeTimer !== null) clearTimeout(noticeTimer);
        var ms = typeof options.autoCloseMs === 'number' ? options.autoCloseMs : DEFAULT_DOWNLOAD_MS;
        if (ms > 0) {
            noticeTimer = setTimeout(hideDownloadNotice, ms);
        }
        return { close: hideDownloadNotice };
    }

    // ---- Declarative attribute lookup helpers ----
    function readBusySpec(primary, fallback) {
        var candidates = [];
        if (primary) candidates.push(primary);
        if (fallback && fallback !== primary) candidates.push(fallback);
        for (var i = 0; i < candidates.length; i++) {
            var el = candidates[i];
            if (!el || !el.getAttribute) continue;
            if (el.hasAttribute('data-no-busy-dialog')) return null;
            if (el.hasAttribute('data-busy-dialog')) {
                return {
                    kind: 'dialog',
                    message: el.getAttribute('data-busy-dialog') || 'Working\u2026',
                    detail: el.getAttribute('data-busy-detail') || (fallback && fallback.getAttribute && fallback.getAttribute('data-busy-detail')) || ''
                };
            }
            if (el.hasAttribute('data-busy-download')) {
                return {
                    kind: 'download',
                    message: el.getAttribute('data-busy-download') || 'Preparing download\u2026'
                };
            }
        }
        // Check ancestor container (e.g. a card or form wrapping multiple triggers)
        var ancestor = primary && primary.closest ? primary.closest('[data-busy-dialog], [data-busy-download]') : null;
        if (ancestor && (!primary.closest || !primary.closest('[data-no-busy-dialog]'))) {
            if (ancestor.hasAttribute('data-busy-dialog')) {
                return {
                    kind: 'dialog',
                    message: ancestor.getAttribute('data-busy-dialog') || 'Working\u2026',
                    detail: ancestor.getAttribute('data-busy-detail') || ''
                };
            }
            if (ancestor.hasAttribute('data-busy-download')) {
                return {
                    kind: 'download',
                    message: ancestor.getAttribute('data-busy-download') || 'Preparing download\u2026'
                };
            }
        }
        return null;
    }

    function hasHtmxTrigger(el) {
        if (!el || !el.hasAttribute) return false;
        return el.hasAttribute('hx-get') || el.hasAttribute('hx-post') ||
            el.hasAttribute('hx-put') || el.hasAttribute('hx-patch') || el.hasAttribute('hx-delete');
    }

    document.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('button, input[type="submit"], input[type="image"]') : null;
        if (btn && btn.form) {
            lastClickedSubmitter = btn;
            lastClickedAt = Date.now();
        }
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!a || hasHtmxTrigger(a)) return;
        var target = a.getAttribute('target');
        if (target && target !== '_self') return;
        var spec = readBusySpec(a, null);
        if (!spec) return;
        if (spec.kind === 'download') {
            showDownloadNotice(spec.message);
        } else {
            open(spec.message, { detail: spec.detail });
        }
    });

    document.addEventListener('submit', function (e) {
        if (e.defaultPrevented) return;
        var form = e.target;
        var submitter = e.submitter || null;
        if (!form) return;
        var method = (submitter && submitter.getAttribute('formmethod')) || form.getAttribute('method');
        if (method && method.toLowerCase() === 'dialog') return;
        var target = (submitter && submitter.getAttribute('formtarget')) || form.getAttribute('target');
        if (target && target !== '_self') return;
        // HTMX-powered forms handle their lifecycle via htmx:beforeRequest / afterRequest.
        if (hasHtmxTrigger(form) || hasHtmxTrigger(submitter)) return;

        var spec = readBusySpec(submitter, form);
        if (!spec) return;
        if (spec.kind === 'download') {
            showDownloadNotice(spec.message);
            return;
        }
        var disableEl = submitter || form.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
        open(spec.message, { detail: spec.detail, disableEl: disableEl });
    });

    // ---- HTMX integration ----
    function requestKey(e) {
        return (e.detail && e.detail.xhr) || e.target;
    }

    document.addEventListener('htmx:beforeRequest', function (e) {
        if (e.defaultPrevented) return;
        var elt = (e.detail && e.detail.elt) || e.target;
        if (!elt) return;
        var trigger = elt.getAttribute && elt.getAttribute('hx-trigger');
        if (trigger && /(^|[\s,])every\s/.test(trigger)) return; // background poll

        var submitter = null;
        if (lastClickedSubmitter && (Date.now() - lastClickedAt) >= 1000) {
            lastClickedSubmitter = null;
        }
        if (elt.tagName === 'FORM' && lastClickedSubmitter && lastClickedSubmitter.form === elt) {
            submitter = lastClickedSubmitter;
            lastClickedSubmitter = null;
        }
        var spec = readBusySpec(submitter || elt, elt);
        if (!spec) return;
        if (spec.kind === 'download') {
            showDownloadNotice(spec.message);
            return;
        }
        var disableEl = submitter || (elt.tagName === 'BUTTON' || elt.tagName === 'INPUT' ? elt : null);
        openWithToken(requestKey(e), spec.message, { detail: spec.detail, disableEl: disableEl });
    });

    ['htmx:afterRequest', 'htmx:sendError', 'htmx:timeout', 'htmx:responseError'].forEach(function (name) {
        document.addEventListener(name, function (e) {
            closeToken(requestKey(e));
        });
    });

    document.addEventListener('htmx:xhr:abort', function (e) {
        closeToken(requestKey(e));
    });

    document.addEventListener('htmx:beforeCleanupElement', function (e) {
        var el = (e.detail && e.detail.elt) || e.target;
        if (lastClickedSubmitter && el && el.contains && el.contains(lastClickedSubmitter)) {
            lastClickedSubmitter = null;
        }
    });

    window.addEventListener('pageshow', function () {
        closeAll();
        hideDownloadNotice();
    });

    global.OconecoBusyDialog = {
        open: open,
        track: track,
        closeAll: closeAll,
        showDownloadNotice: showDownloadNotice,
        hideDownloadNotice: hideDownloadNotice,
        formatSeconds: formatSeconds,
        DEFAULT_SLOW_MS: DEFAULT_SLOW_MS
    };
})(window);
