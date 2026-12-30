/**
 * HTMX resilience (oconeco-ui#264): three calm recovery helpers wired once into HTMX 2.x events.
 * Load once in the layout alongside `css/htmx-resilience.css` and `js/click-feedback.js` (and
 * `js/toast.js` for optimistic-toggle rollback notifications); guarded against double loading.
 *
 *   1. Slow-swap dimming: when an HTMX request targeting a table, panel or container exceeds
 *      ~350 ms, keeps existing content visible at 60% opacity (`.oc-swap-dimmed`) with
 *      `aria-busy="true"` instead of blanking the container or causing layout jump. Cooperates
 *      with `click-feedback.js`: never adds a fifth loading indicator and never claims or clears
 *      `aria-busy` when another script already set it on the same element.
 *   2. Inline panel error + Retry: when a fragment/panel HTMX request fails (`htmx:responseError`,
 *      `htmx:sendError`, `htmx:timeout`), renders a compact `--bad`/`--bad-soft` inline error card
 *      inside the panel with one plain-language sentence, a Retry button, and a copyable error
 *      code/timestamp. Never kills the page or dumps raw JSON. Retry replays GET automatically via
 *      `htmx.ajax`; for non-GET methods it re-triggers the original element so its normal
 *      confirmation flow still applies.
 *   3. Optimistic toggles with rollback (`data-optimistic-toggle`): flips opt-in boolean toggles
 *      and clickable state pills (`aria-pressed`, `aria-checked`, or `<input type="checkbox">`)
 *      immediately on request start; if the server request fails, automatically rolls back the DOM
 *      state and surfaces an error toast via `window.toast.error(...)`.
 *
 * Cleanup: all listeners are delegated once on `document`/`window`, and element-scoped timers and
 * state maps are torn down on `htmx:beforeCleanupElement` and `pageshow`.
 *
 * Opt-outs:
 *   - `data-no-resilience` on trigger/target/ancestor disables dimming and inline error cards.
 *   - `data-no-dim` disables slow-swap dimming for a request/container.
 *   - `data-no-error-card` disables inline error card rendering for a request/container.
 *   - Background polls (`hx-trigger` containing `every`) skip dimming unless `data-resilience-dim`
 *     is set.
 */
(function (global) {
    'use strict';

    var LOAD_GUARD = '__oconecoHtmxResilienceLoaded';
    if (global[LOAD_GUARD]) {
        return;
    }
    global[LOAD_GUARD] = true;

    var DEFAULT_SLOW_MS = 350;
    var MAX_MS = 45000;
    var COPY_FEEDBACK_MS = 1500;

    // BEGIN htmx-resilience-helpers (pure: tests/js/htmx-resilience.test.js runs this block alone; keep free of DOM/globals)
    var LABEL_PAIRS = [
        ['On', 'Off'],
        ['Enabled', 'Disabled'],
        ['Active', 'Inactive'],
        ['Yes', 'No']
    ];

    function parseSlowMs(raw, fallback) {
        if (raw === null || raw === undefined || String(raw).trim() === '') {
            return fallback;
        }
        var parsed = Number(raw);
        if (!isFinite(parsed) || parsed < 0) {
            return fallback;
        }
        return Math.round(parsed);
    }

    function isPollTrigger(triggerAttr) {
        return !!(triggerAttr && /(^|[\s,])every\s/.test(String(triggerAttr)));
    }

    function isRetryableGetMethod(verb) {
        return String(verb || '').trim().toUpperCase() === 'GET';
    }

    function sanitizeRequestId(raw) {
        if (!raw) return '';
        var cleaned = String(raw).trim().replace(/[^A-Za-z0-9._:-]/g, '');
        return cleaned.slice(0, 48);
    }

    function formatUtcTimestamp(dateOrMs) {
        var d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs);
        if (isNaN(d.getTime())) {
            return '';
        }
        return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
    }

    function buildErrorMessage(kind, status, customMessage) {
        if (customMessage && String(customMessage).trim() !== '') {
            return String(customMessage).trim();
        }
        if (kind === 'timeout') {
            return 'The request timed out before the server responded.';
        }
        var code = Number(status) || 0;
        if (kind === 'network' || code === 0) {
            return 'Could not reach the server. Check your connection and try again.';
        }
        if (code === 401) {
            return 'Your session may have expired. Sign in again and retry.';
        }
        if (code === 403) {
            return 'You do not have permission to load this section.';
        }
        if (code === 404) {
            return 'This section could not be found.';
        }
        if (code === 408 || code === 504) {
            return 'The server took too long to respond.';
        }
        if (code === 429) {
            return 'Too many requests right now. Wait a moment and try again.';
        }
        if (code >= 500 && code <= 599) {
            return 'The server ran into a problem loading this section.';
        }
        if (code >= 400 && code <= 499) {
            return 'This request could not be completed.';
        }
        return 'Something went wrong loading this section.';
    }

    function formatErrorCode(kind, status, timestampIso, requestId) {
        var code = Number(status) || 0;
        var prefix;
        if (kind === 'timeout') {
            prefix = 'TIMEOUT';
        } else if (kind === 'network' || code === 0) {
            prefix = 'NET_ERR';
        } else {
            prefix = 'HTTP ' + code;
        }
        var parts = [prefix];
        var reqId = sanitizeRequestId(requestId);
        if (reqId) {
            parts.push(reqId);
        }
        if (timestampIso) {
            parts.push(String(timestampIso));
        }
        return parts.join(' \u00b7 ');
    }

    function splitClasses(raw) {
        if (!raw) return [];
        return String(raw).trim().split(/\s+/).filter(Boolean);
    }

    function flipKnownLabel(currentText, nextState) {
        var trimmed = String(currentText || '').trim();
        for (var i = 0; i < LABEL_PAIRS.length; i++) {
            var onWord = LABEL_PAIRS[i][0];
            var offWord = LABEL_PAIRS[i][1];
            if (trimmed === onWord || trimmed === offWord) {
                return nextState ? onWord : offWord;
            }
        }
        return null;
    }

    function computeToggleFlip(currentState, opts) {
        opts = opts || {};
        var nextState = !currentState;
        var nextLabel = null;
        if (opts.onLabel != null && opts.offLabel != null &&
            String(opts.onLabel) !== '' && String(opts.offLabel) !== '') {
            nextLabel = nextState ? String(opts.onLabel) : String(opts.offLabel);
        } else if (opts.currentText != null) {
            nextLabel = flipKnownLabel(opts.currentText, nextState);
        }

        var addClasses = [];
        var removeClasses = [];
        var hasCustomClasses = (opts.onClass != null && String(opts.onClass).trim() !== '') ||
            (opts.offClass != null && String(opts.offClass).trim() !== '');
        if (hasCustomClasses) {
            addClasses = splitClasses(nextState ? opts.onClass : opts.offClass);
            removeClasses = splitClasses(nextState ? opts.offClass : opts.onClass);
        } else {
            var curr = Array.isArray(opts.currentClasses) ? opts.currentClasses : splitClasses(opts.currentClasses);
            if (curr.indexOf('ui-badge-ok') !== -1 || curr.indexOf('ui-badge-neutral') !== -1) {
                addClasses = nextState ? ['ui-badge-ok'] : ['ui-badge-neutral'];
                removeClasses = nextState ? ['ui-badge-neutral'] : ['ui-badge-ok'];
            }
        }

        var nextDataState = null;
        if (opts.dataState === 'on' || opts.dataState === 'off') {
            nextDataState = nextState ? 'on' : 'off';
        } else if (opts.dataState === 'true' || opts.dataState === 'false') {
            nextDataState = nextState ? 'true' : 'false';
        }

        return {
            nextState: nextState,
            nextLabel: nextLabel,
            addClasses: addClasses,
            removeClasses: removeClasses,
            nextDataState: nextDataState
        };
    }

    function buildRollbackToastMessage(label, customMessage) {
        if (customMessage && String(customMessage).trim() !== '') {
            return String(customMessage).trim();
        }
        if (label && String(label).trim() !== '') {
            return 'Could not update ' + String(label).trim() + ' \u2014 reverted.';
        }
        return 'Could not save change \u2014 reverted to previous state.';
    }
    // END htmx-resilience-helpers

    var config = {
        slowMs: DEFAULT_SLOW_MS,
        now: function () { return Date.now(); }
    };

    var INLINE_CONTROL_TAGS = {
        INPUT: true,
        TEXTAREA: true,
        SELECT: true,
        OPTION: true,
        BUTTON: true,
        A: true
    };
    var TABLE_INTERNAL_TAGS = {
        TABLE: true,
        TBODY: true,
        THEAD: true,
        TFOOT: true,
        TR: true,
        TD: true,
        TH: true
    };
    var LIST_TAGS = {
        UL: true,
        OL: true
    };

    var activeRequests = new Map();      // reqKey -> request entry
    var targetDimState = new Map();      // targetEl -> { count, ownedAriaBusy }
    var errorCardsByTarget = new Map();  // targetEl -> cardEl
    var retryByCard = new Map();         // cardEl -> { target, elt, verb, url, swap, select, codeText, copyTimer }
    var pendingTogglesByEl = new Map();  // toggleEl -> { latestReqKey, confirmedSnap }
    var swappedXhrs = new WeakSet();     // xhr -> true when HTMX actually swapped the response (e.g. 422)

    function requestKey(e) {
        return (e && e.detail && e.detail.xhr) || (e && e.detail && e.detail.elt) || (e && e.target);
    }

    function closestAttr(el, attr) {
        return !!(el && el.closest && el.closest('[' + attr + ']'));
    }

    function readAttr(el, target, attr) {
        if (el && el.getAttribute && el.hasAttribute(attr)) {
            return el.getAttribute(attr);
        }
        if (target && target.getAttribute && target.hasAttribute(attr)) {
            return target.getAttribute(attr);
        }
        return null;
    }

    function isWholeDocument(el) {
        return !el || el === document || el === document.body || el === document.documentElement ||
            el.tagName === 'BODY' || el.tagName === 'HTML' || el.tagName === 'HEAD';
    }

    // A form only owns a toggle when that toggle is what triggered the request (the submitter, or
    // the control whose change event fired). A Save button or autosave of another field must not
    // flip a pill that merely lives inside the same form.
    function findOptimisticToggle(elt, detail) {
        if (!elt || elt.nodeType !== 1) return null;
        if (elt.tagName !== 'FORM') {
            return elt.hasAttribute('data-optimistic-toggle') ? elt : null;
        }
        var ev = detail && ((detail.requestConfig && detail.requestConfig.triggeringEvent) || detail.triggeringEvent);
        var origin = ev && (ev.submitter || ev.target);
        if (!origin || origin.nodeType !== 1 || origin === elt || !elt.contains(origin)) return null;
        var holder = origin.closest('[data-optimistic-toggle]');
        if (holder && holder !== elt && elt.contains(holder)) return holder;
        if (elt.hasAttribute('data-optimistic-toggle') &&
            origin.matches('[aria-pressed], [aria-checked], input[type="checkbox"]')) {
            return origin;
        }
        return null;
    }

    function resolveSwapStyle(elt, target, reqCfg) {
        if (reqCfg && reqCfg.swapStyle) {
            return reqCfg.swapStyle;
        }
        var swapHolder = elt && elt.closest ? elt.closest('[hx-swap], [data-hx-swap]') : null;
        if (swapHolder) {
            return swapHolder.getAttribute('hx-swap') || swapHolder.getAttribute('data-hx-swap');
        }
        if (target && target.getAttribute) {
            var tSwap = target.getAttribute('hx-swap') || target.getAttribute('data-hx-swap');
            if (tSwap) return tSwap;
        }
        return (global.htmx && global.htmx.config && global.htmx.config.defaultSwapStyle) || 'innerHTML';
    }

    function resolveSelectExpr(elt) {
        var holder = elt && elt.closest ? elt.closest('[hx-select], [data-hx-select]') : null;
        if (!holder) return null;
        return holder.getAttribute('hx-select') || holder.getAttribute('data-hx-select') || null;
    }

    function resolveRequestVerb(elt, reqCfg) {
        if (reqCfg && reqCfg.verb) {
            return String(reqCfg.verb).toLowerCase();
        }
        if (elt && elt.hasAttribute) {
            if (elt.hasAttribute('hx-get') || elt.hasAttribute('data-hx-get')) return 'get';
            if (elt.hasAttribute('hx-post') || elt.hasAttribute('data-hx-post')) return 'post';
            if (elt.hasAttribute('hx-put') || elt.hasAttribute('data-hx-put')) return 'put';
            if (elt.hasAttribute('hx-patch') || elt.hasAttribute('data-hx-patch')) return 'patch';
            if (elt.hasAttribute('hx-delete') || elt.hasAttribute('data-hx-delete')) return 'delete';
        }
        return 'get';
    }

    function resolveRequestUrl(elt, detail) {
        if (detail && detail.pathInfo) {
            if (detail.pathInfo.finalRequestPath) return detail.pathInfo.finalRequestPath;
            if (detail.pathInfo.requestPath) return detail.pathInfo.requestPath;
        }
        if (detail && detail.requestConfig && detail.requestConfig.path) {
            return detail.requestConfig.path;
        }
        if (elt && elt.getAttribute) {
            return elt.getAttribute('hx-get') || elt.getAttribute('data-hx-get') ||
                elt.getAttribute('hx-post') || elt.getAttribute('data-hx-post') ||
                elt.getAttribute('hx-put') || elt.getAttribute('data-hx-put') ||
                elt.getAttribute('hx-patch') || elt.getAttribute('data-hx-patch') ||
                elt.getAttribute('hx-delete') || elt.getAttribute('data-hx-delete') || '';
        }
        return '';
    }

    // ---- 1. Slow-swap dimming ----------------------------------------------------------------

    function shouldDim(elt, target, swap, toggleEl) {
        if (toggleEl) return false;
        if (isWholeDocument(target)) return false;
        if (closestAttr(elt, 'data-no-resilience') || closestAttr(target, 'data-no-resilience')) return false;
        if (closestAttr(elt, 'data-no-dim') || closestAttr(target, 'data-no-dim')) return false;
        if (swap && /^\s*none\b/i.test(swap)) return false;

        var explicitOptIn = (elt && elt.hasAttribute && elt.hasAttribute('data-resilience-dim')) ||
            (target && target.hasAttribute && target.hasAttribute('data-resilience-dim'));
        if (!explicitOptIn) {
            var triggerAttr = elt && elt.getAttribute && (elt.getAttribute('hx-trigger') || elt.getAttribute('data-hx-trigger'));
            if (isPollTrigger(triggerAttr)) return false;
            if (INLINE_CONTROL_TAGS[target.tagName]) return false;
        }
        return true;
    }

    function applyDim(target) {
        if (!target || !target.isConnected) return false;
        var st = targetDimState.get(target);
        if (!st) {
            // Cooperate with click-feedback.js and working.js: never claim aria-busy if already set.
            var alreadyBusy = target.getAttribute('aria-busy') === 'true';
            st = { count: 0, ownedAriaBusy: !alreadyBusy };
            targetDimState.set(target, st);
            if (!alreadyBusy) {
                target.setAttribute('aria-busy', 'true');
            }
            target.classList.add('oc-swap-dimmed');
        }
        st.count += 1;
        return true;
    }

    function releaseDim(target) {
        if (!target) return;
        var st = targetDimState.get(target);
        if (!st) return;
        st.count -= 1;
        if (st.count <= 0) {
            targetDimState.delete(target);
            target.classList.remove('oc-swap-dimmed');
            if (st.ownedAriaBusy) {
                target.removeAttribute('aria-busy');
            }
        }
    }

    function clearRequestTimers(entry) {
        if (entry.slowTimer !== null) {
            clearTimeout(entry.slowTimer);
            entry.slowTimer = null;
        }
        if (entry.maxTimer !== null) {
            clearTimeout(entry.maxTimer);
            entry.maxTimer = null;
        }
    }

    function finishRequest(reqKey) {
        var entry = activeRequests.get(reqKey);
        if (!entry) return;
        clearRequestTimers(entry);
        if (entry.dimmed) {
            entry.dimmed = false;
            releaseDim(entry.target);
        }
        activeRequests.delete(reqKey);
    }

    // ---- 2. Inline panel error + Retry card --------------------------------------------------

    function removeErrorCard(cardEl) {
        if (!cardEl) return;
        var info = retryByCard.get(cardEl);
        if (info) {
            if (info.copyTimer !== null) {
                clearTimeout(info.copyTimer);
                info.copyTimer = null;
            }
            if (errorCardsByTarget.get(info.target) === cardEl) {
                errorCardsByTarget.delete(info.target);
            }
            retryByCard.delete(cardEl);
        }
        if (cardEl.parentNode) {
            cardEl.parentNode.removeChild(cardEl);
        }
    }

    function removeErrorCardFor(target) {
        if (!target) return;
        var card = errorCardsByTarget.get(target);
        if (card) {
            removeErrorCard(card);
        }
    }

    function resolveErrorPlacement(target) {
        if (!target || !target.isConnected || isWholeDocument(target)) {
            return null;
        }
        if (TABLE_INTERNAL_TAGS[target.tagName]) {
            var table = target.tagName === 'TABLE' ? target : target.closest('table');
            var anchor = table || target;
            if (anchor.parentElement && !isWholeDocument(anchor.parentElement)) {
                return { mode: 'before', ref: anchor };
            }
            return anchor.parentElement ? { mode: 'before', ref: anchor } : null;
        }
        if (LIST_TAGS[target.tagName] && target.parentElement) {
            return { mode: 'before', ref: target };
        }
        if (target.hasAttribute('data-panel')) {
            var body = target.querySelector('[data-panel-body]');
            if (body) {
                return { mode: 'prepend', container: body };
            }
        }
        return { mode: 'prepend', container: target };
    }

    function readRequestId(xhr) {
        if (!xhr || typeof xhr.getResponseHeader !== 'function') return '';
        try {
            return xhr.getResponseHeader('X-Request-Id') ||
                xhr.getResponseHeader('X-Correlation-Id') ||
                xhr.getResponseHeader('X-Trace-Id') || '';
        } catch (err) {
            return '';
        }
    }

    function buildErrorCardEl(message, codeText, canRetry) {
        var card = document.createElement('div');
        card.className = 'oc-resilience-error';
        card.setAttribute('role', 'alert');
        card.setAttribute('data-oc-resilience-error', '');

        var main = document.createElement('div');
        main.className = 'oc-resilience-error__main';

        var svgNS = 'http://www.w3.org/2000/svg';
        var icon = document.createElementNS(svgNS, 'svg');
        icon.setAttribute('class', 'oc-resilience-error__icon');
        icon.setAttribute('viewBox', '0 0 16 16');
        icon.setAttribute('fill', 'none');
        icon.setAttribute('stroke', 'currentColor');
        icon.setAttribute('stroke-width', '1.8');
        icon.setAttribute('aria-hidden', 'true');
        var path = document.createElementNS(svgNS, 'path');
        path.setAttribute('d', 'M4 4l8 8M12 4l-8 8');
        icon.appendChild(path);
        main.appendChild(icon);

        var sr = document.createElement('span');
        sr.className = 'oc-resilience-sr';
        sr.textContent = 'Error: ';
        main.appendChild(sr);

        var msg = document.createElement('span');
        msg.className = 'oc-resilience-error__msg';
        msg.setAttribute('data-oc-resilience-message', '');
        msg.textContent = message;
        main.appendChild(msg);

        card.appendChild(main);

        var actions = document.createElement('div');
        actions.className = 'oc-resilience-error__actions';

        var codeEl = document.createElement('code');
        codeEl.className = 'oc-resilience-error__code';
        codeEl.setAttribute('data-oc-resilience-code', '');
        codeEl.textContent = codeText;
        actions.appendChild(codeEl);

        var copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'oc-resilience-error__btn';
        copyBtn.setAttribute('data-oc-resilience-copy', '');
        copyBtn.setAttribute('aria-label', 'Copy error details');
        copyBtn.textContent = 'Copy';
        actions.appendChild(copyBtn);

        if (canRetry) {
            var retryBtn = document.createElement('button');
            retryBtn.type = 'button';
            retryBtn.className = 'oc-resilience-error__btn oc-resilience-error__retry';
            retryBtn.setAttribute('data-oc-resilience-retry', '');
            retryBtn.textContent = 'Retry';
            actions.appendChild(retryBtn);
        }

        card.appendChild(actions);
        return card;
    }

    function renderPanelError(entry, kind, xhr) {
        var target = entry.target;
        var elt = entry.elt;
        if (!target || !target.isConnected || isWholeDocument(target)) return;
        if (closestAttr(elt, 'data-no-resilience') || closestAttr(target, 'data-no-resilience')) return;
        if (closestAttr(elt, 'data-no-error-card') || closestAttr(target, 'data-no-error-card')) return;
        if (xhr && swappedXhrs.has(xhr)) return;

        var placement = resolveErrorPlacement(target);
        if (!placement) return;

        removeErrorCardFor(target);

        var status = xhr ? Number(xhr.status) || 0 : 0;
        var customMessage = readAttr(elt, target, 'data-error-message');
        var message = buildErrorMessage(kind, status, customMessage);
        var ts = formatUtcTimestamp(config.now());
        var codeText = formatErrorCode(kind, status, ts, readRequestId(xhr));

        var isGet = isRetryableGetMethod(entry.verb);
        var canRetry = (isGet && !!entry.url && !!global.htmx && typeof global.htmx.ajax === 'function') ||
            (!isGet && !!(elt && elt.isConnected));

        var card = buildErrorCardEl(message, codeText, canRetry);

        if (placement.mode === 'before') {
            placement.ref.parentNode.insertBefore(card, placement.ref);
        } else {
            placement.container.insertBefore(card, placement.container.firstChild);
        }

        errorCardsByTarget.set(target, card);
        retryByCard.set(card, {
            target: target,
            elt: elt,
            verb: entry.verb,
            url: entry.url,
            swap: entry.swap,
            select: entry.select,
            codeText: codeText,
            copyTimer: null
        });
    }

    function copyTextToClipboard(text) {
        if (global.navigator && global.navigator.clipboard &&
            typeof global.navigator.clipboard.writeText === 'function') {
            return global.navigator.clipboard.writeText(text).catch(function () {
                return fallbackCopy(text);
            });
        }
        return Promise.resolve(fallbackCopy(text));
    }

    function fallbackCopy(text) {
        if (!document.body) return false;
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        ta.style.pointerEvents = 'none';
        document.body.appendChild(ta);
        ta.select();
        var ok = false;
        try {
            ok = document.execCommand('copy');
        } catch (err) {
            ok = false;
        }
        document.body.removeChild(ta);
        return ok;
    }

    function handleCopyClick(btn, cardEl) {
        var info = retryByCard.get(cardEl);
        if (!info) return;
        copyTextToClipboard(info.codeText).then(function () {
            if (!btn.isConnected || !retryByCard.has(cardEl)) return;
            if (info.copyTimer !== null) {
                clearTimeout(info.copyTimer);
            }
            btn.textContent = 'Copied';
            info.copyTimer = setTimeout(function () {
                info.copyTimer = null;
                if (btn.isConnected) {
                    btn.textContent = 'Copy';
                }
            }, COPY_FEEDBACK_MS);
        });
    }

    function replayNonGetElement(elt) {
        if (!elt || !elt.isConnected) return false;
        if (elt.tagName === 'FORM') {
            if (typeof elt.requestSubmit === 'function') {
                elt.requestSubmit();
                return true;
            }
            if (global.htmx && typeof global.htmx.trigger === 'function') {
                global.htmx.trigger(elt, 'submit');
                return true;
            }
            elt.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
            return true;
        }
        if (elt.tagName === 'BUTTON' || elt.tagName === 'A' ||
            (elt.tagName === 'INPUT' && (elt.type === 'submit' || elt.type === 'button'))) {
            elt.click();
            return true;
        }
        if (elt.tagName === 'SELECT' || elt.tagName === 'INPUT' || elt.tagName === 'TEXTAREA') {
            elt.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        elt.click();
        return true;
    }

    function requestSourceFor(targetEl) {
        if (targetEl._ocPanelSource && targetEl._ocPanelSource.isConnected) return targetEl._ocPanelSource;
        var el = document.createElement('span');
        el.hidden = true;
        el.setAttribute('data-table-panel-source', '');
        el._ocPanelOwner = targetEl;
        document.body.appendChild(el);
        targetEl._ocPanelSource = el;
        return el;
    }

    function handleRetryClick(btn, cardEl) {
        var info = retryByCard.get(cardEl);
        if (!info) return;

        if (isRetryableGetMethod(info.verb)) {
            if (!info.url || !info.target || !info.target.isConnected) return;
            if (!global.htmx || typeof global.htmx.ajax !== 'function') return;
            btn.disabled = true;
            // A source of its own keeps htmx from marking <body> `htmx-request`, which would show every
            // `.htmx-indicator` on the page (issue #410). Shared with table-expand.js's panel loads
            // (same target element, same property) so both queue together.
            var ajaxOpts = { target: info.target, source: requestSourceFor(info.target) };
            if (info.swap) ajaxOpts.swap = info.swap;
            if (info.select) ajaxOpts.select = info.select;
            global.htmx.ajax('GET', info.url, ajaxOpts);
            return;
        }

        // Non-GET: re-trigger the original element so its normal confirmation/validation still runs.
        replayNonGetElement(info.elt);
    }

    // ---- 3. Optimistic toggles with rollback -------------------------------------------------

    function getToggleLabelTarget(el) {
        var explicit = el.querySelector && el.querySelector('[data-optimistic-label]');
        if (explicit) return explicit;
        // Only mutate direct textContent when the toggle contains no element children (preserves icons).
        if (el.children && el.children.length === 0) {
            return el;
        }
        return null;
    }

    function readToggleState(el) {
        if (el.tagName === 'INPUT' && el.type === 'checkbox') {
            return { kind: 'checkbox', value: !!el.checked };
        }
        if (el.hasAttribute('aria-pressed')) {
            return { kind: 'aria-pressed', value: el.getAttribute('aria-pressed') === 'true', hadAttr: true };
        }
        if (el.hasAttribute('aria-checked')) {
            return { kind: 'aria-checked', value: el.getAttribute('aria-checked') === 'true', hadAttr: true };
        }
        var dataState = el.getAttribute('data-state');
        var inferred = dataState === 'on' || dataState === 'true' || el.classList.contains('ui-badge-ok');
        return { kind: 'aria-pressed', value: inferred, hadAttr: false };
    }

    function snapshotToggle(el) {
        var state = readToggleState(el);
        var labelTarget = getToggleLabelTarget(el);
        // For checkboxes, the browser flips `el.checked` on click BEFORE `htmx:beforeRequest`,
        // so the confirmed pre-click state is `!el.checked`.
        var confirmedBool = state.kind === 'checkbox' ? !state.value : state.value;
        return {
            kind: state.kind,
            hadAttr: state.hadAttr,
            confirmedBool: confirmedBool,
            labelTarget: labelTarget,
            prevText: labelTarget ? labelTarget.textContent : null,
            prevDataState: el.hasAttribute('data-state') ? el.getAttribute('data-state') : null,
            addedClasses: [],
            removedClasses: []
        };
    }

    function startOptimisticToggle(reqKey, toggleEl) {
        var existing = pendingTogglesByEl.get(toggleEl);
        var snap = existing ? existing.confirmedSnap : snapshotToggle(toggleEl);
        var currentState = readToggleState(toggleEl);

        if (currentState.kind !== 'checkbox') {
            var labelTarget = snap.labelTarget;
            var flip = computeToggleFlip(currentState.value, {
                onLabel: toggleEl.getAttribute('data-on-label'),
                offLabel: toggleEl.getAttribute('data-off-label'),
                currentText: labelTarget ? labelTarget.textContent : null,
                onClass: toggleEl.getAttribute('data-on-class'),
                offClass: toggleEl.getAttribute('data-off-class'),
                currentClasses: Array.from(toggleEl.classList),
                dataState: toggleEl.getAttribute('data-state')
            });

            toggleEl.setAttribute(currentState.kind, flip.nextState ? 'true' : 'false');

            if (flip.nextLabel !== null && labelTarget) {
                labelTarget.textContent = flip.nextLabel;
            }
            if (flip.nextDataState !== null) {
                toggleEl.setAttribute('data-state', flip.nextDataState);
            }

            // Record only classes we actually added/removed relative to the confirmed baseline.
            var added = [];
            var removed = [];
            flip.removeClasses.forEach(function (cls) {
                if (toggleEl.classList.contains(cls)) {
                    toggleEl.classList.remove(cls);
                    removed.push(cls);
                }
            });
            flip.addClasses.forEach(function (cls) {
                if (!toggleEl.classList.contains(cls)) {
                    toggleEl.classList.add(cls);
                    added.push(cls);
                }
            });

            if (!existing) {
                snap.addedClasses = added;
                snap.removedClasses = removed;
            } else {
                // Re-track diff against confirmed classes across rapid flips.
                added.forEach(function (cls) {
                    var remIdx = snap.removedClasses.indexOf(cls);
                    if (remIdx !== -1) {
                        snap.removedClasses.splice(remIdx, 1);
                    } else if (snap.addedClasses.indexOf(cls) === -1) {
                        snap.addedClasses.push(cls);
                    }
                });
                removed.forEach(function (cls) {
                    var addIdx = snap.addedClasses.indexOf(cls);
                    if (addIdx !== -1) {
                        snap.addedClasses.splice(addIdx, 1);
                    } else if (snap.removedClasses.indexOf(cls) === -1) {
                        snap.removedClasses.push(cls);
                    }
                });
            }

            toggleEl.dispatchEvent(new CustomEvent('oconeco:optimistic-toggle', {
                bubbles: true,
                detail: { element: toggleEl, nextState: flip.nextState }
            }));
        } else {
            toggleEl.dispatchEvent(new CustomEvent('oconeco:optimistic-toggle', {
                bubbles: true,
                detail: { element: toggleEl, nextState: currentState.value }
            }));
        }

        toggleEl.setAttribute('data-optimistic-pending', 'true');
        pendingTogglesByEl.set(toggleEl, {
            latestReqKey: reqKey,
            confirmedSnap: snap
        });
        return snap;
    }

    function commitOptimisticToggle(reqKey, toggleEl) {
        var pending = pendingTogglesByEl.get(toggleEl);
        if (!pending || pending.latestReqKey !== reqKey) return;
        pendingTogglesByEl.delete(toggleEl);
        if (toggleEl && toggleEl.isConnected) {
            toggleEl.removeAttribute('data-optimistic-pending');
        }
    }

    function rollbackOptimisticToggle(reqKey, toggleEl, kind, xhr, silent) {
        var pending = pendingTogglesByEl.get(toggleEl);
        if (!pending || pending.latestReqKey !== reqKey) return;
        pendingTogglesByEl.delete(toggleEl);
        if (!toggleEl || !toggleEl.isConnected) return;

        var snap = pending.confirmedSnap;
        if (snap.kind === 'checkbox') {
            toggleEl.checked = snap.confirmedBool;
        } else {
            if (snap.hadAttr) {
                toggleEl.setAttribute(snap.kind, snap.confirmedBool ? 'true' : 'false');
            } else {
                toggleEl.removeAttribute(snap.kind);
            }
            if (snap.labelTarget && snap.prevText !== null) {
                snap.labelTarget.textContent = snap.prevText;
            }
            if (snap.prevDataState !== null) {
                toggleEl.setAttribute('data-state', snap.prevDataState);
            } else if (toggleEl.hasAttribute('data-state')) {
                toggleEl.removeAttribute('data-state');
            }
            snap.addedClasses.forEach(function (cls) {
                toggleEl.classList.remove(cls);
            });
            snap.removedClasses.forEach(function (cls) {
                toggleEl.classList.add(cls);
            });
        }
        toggleEl.removeAttribute('data-optimistic-pending');
        if (silent) return; // aborted by the user/navigation: restore state, no error toast

        var label = toggleEl.getAttribute('aria-label') || '';
        var customMsg = toggleEl.getAttribute('data-error-message');
        var toastMsg = buildRollbackToastMessage(label, customMsg);
        if (global.toast && typeof global.toast.error === 'function') {
            global.toast.error(toastMsg);
        }

        var status = xhr ? Number(xhr.status) || 0 : 0;
        var codeText = formatErrorCode(kind, status, formatUtcTimestamp(config.now()), readRequestId(xhr));
        toggleEl.dispatchEvent(new CustomEvent('oconeco:optimistic-rollback', {
            bubbles: true,
            detail: {
                element: toggleEl,
                restoredState: snap.confirmedBool,
                status: status,
                errorCode: codeText
            }
        }));
    }

    // ---- Cleanup on swap-out and bfcache -----------------------------------------------------

    function containsOrSame(root, node) {
        if (!root || !node) return false;
        return root === node || (typeof root.contains === 'function' && root.contains(node));
    }

    function cleanupSubtree(root) {
        activeRequests.forEach(function (entry, key) {
            if (containsOrSame(root, entry.target) || containsOrSame(root, entry.elt) ||
                containsOrSame(root, entry.toggleEl)) {
                clearRequestTimers(entry);
                if (entry.dimmed && containsOrSame(root, entry.target)) {
                    entry.dimmed = false;
                    releaseDim(entry.target);
                }
                if (entry.toggleEl && containsOrSame(root, entry.toggleEl)) {
                    pendingTogglesByEl.delete(entry.toggleEl);
                }
                if (containsOrSame(root, entry.target)) {
                    activeRequests.delete(key);
                }
            }
        });

        targetDimState.forEach(function (st, targetEl) {
            if (containsOrSame(root, targetEl)) {
                targetEl.classList.remove('oc-swap-dimmed');
                if (st.ownedAriaBusy) {
                    targetEl.removeAttribute('aria-busy');
                }
                targetDimState.delete(targetEl);
            }
        });

        Array.from(retryByCard.keys()).forEach(function (cardEl) {
            if (containsOrSame(root, cardEl)) {
                var info = retryByCard.get(cardEl);
                if (info && info.copyTimer !== null) {
                    clearTimeout(info.copyTimer);
                    info.copyTimer = null;
                }
                if (info && errorCardsByTarget.get(info.target) === cardEl) {
                    errorCardsByTarget.delete(info.target);
                }
                retryByCard.delete(cardEl);
            }
        });

        Array.from(errorCardsByTarget.entries()).forEach(function (pair) {
            var targetEl = pair[0];
            var cardEl = pair[1];
            if (containsOrSame(root, targetEl)) {
                removeErrorCard(cardEl);
            }
        });

        Array.from(pendingTogglesByEl.keys()).forEach(function (toggleEl) {
            if (containsOrSame(root, toggleEl)) {
                pendingTogglesByEl.delete(toggleEl);
            }
        });
    }

    function clearAll() {
        Array.from(activeRequests.keys()).forEach(finishRequest);
        targetDimState.forEach(function (st, targetEl) {
            targetEl.classList.remove('oc-swap-dimmed');
            if (st.ownedAriaBusy) {
                targetEl.removeAttribute('aria-busy');
            }
        });
        targetDimState.clear();
        pendingTogglesByEl.forEach(function (_pending, toggleEl) {
            if (toggleEl && toggleEl.isConnected) {
                toggleEl.removeAttribute('data-optimistic-pending');
            }
        });
        pendingTogglesByEl.clear();
    }

    // ---- Delegated event listeners -----------------------------------------------------------

    document.addEventListener('htmx:beforeRequest', function (e) {
        if (e.defaultPrevented) return;
        var detail = e.detail || {};
        var elt = detail.elt || e.target;
        var target = detail.target || e.target;
        var reqCfg = detail.requestConfig || {};
        var key = requestKey(e);
        if (!key) return;

        var verb = resolveRequestVerb(elt, reqCfg);
        var url = resolveRequestUrl(elt, detail);
        var swap = resolveSwapStyle(elt, target, reqCfg);
        var select = resolveSelectExpr(elt);
        var toggleEl = findOptimisticToggle(elt, detail);

        var entry = {
            target: target,
            elt: elt,
            verb: verb,
            url: url,
            swap: swap,
            select: select,
            toggleEl: toggleEl,
            slowTimer: null,
            maxTimer: null,
            dimmed: false
        };
        activeRequests.set(key, entry);

        if (toggleEl) {
            startOptimisticToggle(key, toggleEl);
        }

        if (shouldDim(elt, target, swap, toggleEl)) {
            var slowAttr = readAttr(elt, target, 'data-slow-ms');
            var delay = parseSlowMs(slowAttr, config.slowMs);
            entry.slowTimer = setTimeout(function () {
                entry.slowTimer = null;
                if (!activeRequests.has(key)) return;
                if (applyDim(target)) {
                    entry.dimmed = true;
                }
            }, delay);
            entry.maxTimer = setTimeout(function () {
                finishRequest(key);
            }, MAX_MS);
        }
    });

    document.addEventListener('htmx:beforeSwap', function (e) {
        var detail = e.detail || {};
        var xhr = detail.xhr;
        if (xhr && detail.shouldSwap === true) {
            swappedXhrs.add(xhr);
        }
        // Only finish here for non-error no-swap responses (e.g. 204 / HX-Reswap: none);
        // error responses keep their entry until responseError/sendError reads it.
        if (detail.shouldSwap === false && !detail.isError) {
            finishRequest(requestKey(e));
        }
    });

    document.addEventListener('htmx:afterSwap', function (e) {
        var detail = e.detail || {};
        var target = detail.target || e.target;
        if (target) {
            removeErrorCardFor(target);
        }
    });

    document.addEventListener('htmx:afterRequest', function (e) {
        var detail = e.detail || {};
        var key = requestKey(e);
        var entry = activeRequests.get(key);
        var xhr = detail.xhr;
        var status = xhr ? Number(xhr.status) || 0 : 0;

        if (entry && entry.toggleEl && detail.successful) {
            commitOptimisticToggle(key, entry.toggleEl);
        }

        if (detail.successful && detail.target) {
            removeErrorCardFor(detail.target);
        }

        // afterSettle does not fire for 204/304/empty-no-swap or failed responses; clear now.
        if (!detail.successful || status === 204 || status === 304 || status === 0) {
            if (entry) {
                clearRequestTimers(entry);
                if (entry.dimmed) {
                    entry.dimmed = false;
                    releaseDim(entry.target);
                }
                // Order differs by event: responseError fires before afterRequest, but sendError,
                // timeout and sendAbort fire AFTER it (htmx 2 xhr.onerror/ontimeout/onabort call
                // afterRequest first). Those handlers therefore cannot rely on this entry and
                // rebuild what they need from the event detail (see handleFailureEvent).
                activeRequests.delete(key);
            }
        }
    });

    document.addEventListener('htmx:afterSettle', function (e) {
        var detail = e.detail || {};
        var key = requestKey(e);
        var entry = activeRequests.get(key);
        if (entry && entry.toggleEl) {
            commitOptimisticToggle(key, entry.toggleEl);
        }
        var target = (entry && entry.target) || detail.target || e.target;
        if (target) {
            removeErrorCardFor(target);
        }
        finishRequest(key);
    });

    function handleFailureEvent(kind, e) {
        var detail = e.detail || {};
        var key = requestKey(e);
        var entry = activeRequests.get(key);
        var xhr = detail.xhr || null;

        if (!entry) {
            var elt = detail.elt || e.target;
            var target = detail.target || e.target;
            var reqCfg = detail.requestConfig || {};
            entry = {
                target: target,
                elt: elt,
                verb: resolveRequestVerb(elt, reqCfg),
                url: resolveRequestUrl(elt, detail),
                swap: resolveSwapStyle(elt, target, reqCfg),
                select: resolveSelectExpr(elt),
                toggleEl: findOptimisticToggle(elt, detail),
                slowTimer: null,
                maxTimer: null,
                dimmed: false
            };
        }

        clearRequestTimers(entry);
        if (entry.dimmed) {
            entry.dimmed = false;
            releaseDim(entry.target);
        }
        activeRequests.delete(key);

        if (entry.toggleEl) {
            rollbackOptimisticToggle(key, entry.toggleEl, kind, xhr);
            return;
        }

        renderPanelError(entry, kind, xhr);
    }

    document.addEventListener('htmx:responseError', function (e) {
        handleFailureEvent('http', e);
    });

    document.addEventListener('htmx:sendError', function (e) {
        handleFailureEvent('network', e);
    });

    document.addEventListener('htmx:timeout', function (e) {
        handleFailureEvent('timeout', e);
    });

    // htmx fires htmx:sendAbort from xhr.onabort AFTER htmx:afterRequest, so by now the
    // afterRequest handler has already dropped the activeRequests entry. Roll back from the
    // toggle itself (found from detail.elt) keyed by detail.xhr: rollbackOptimisticToggle ignores
    // the call when a newer request on the same toggle has replaced this one, so the newer
    // request keeps ownership. Silent: an abort is the user/navigation, not a failure.
    document.addEventListener('htmx:sendAbort', function (e) {
        var detail = e.detail || {};
        var key = requestKey(e);
        var entry = activeRequests.get(key);
        var toggleEl = entry ? entry.toggleEl : findOptimisticToggle(detail.elt || e.target, detail);
        if (entry) finishRequest(key);
        if (toggleEl) {
            rollbackOptimisticToggle(key, toggleEl, 'abort', null, true);
        }
    });

    document.addEventListener('htmx:beforeCleanupElement', function (e) {
        var root = (e.detail && e.detail.elt) || e.target;
        if (root) {
            cleanupSubtree(root);
        }
    });

    document.addEventListener('click', function (e) {
        var retryBtn = e.target && e.target.closest && e.target.closest('[data-oc-resilience-retry]');
        if (retryBtn) {
            var retryCard = retryBtn.closest('[data-oc-resilience-error]');
            if (retryCard) {
                e.preventDefault();
                handleRetryClick(retryBtn, retryCard);
            }
            return;
        }
        var copyBtn = e.target && e.target.closest && e.target.closest('[data-oc-resilience-copy]');
        if (copyBtn) {
            var copyCard = copyBtn.closest('[data-oc-resilience-error]');
            if (copyCard) {
                e.preventDefault();
                handleCopyClick(copyBtn, copyCard);
            }
        }
    });

    global.addEventListener('pageshow', clearAll);

    global.OconecoHtmxResilience = {
        config: function (opts) {
            if (!opts || typeof opts !== 'object') return { slowMs: config.slowMs };
            if (opts.slowMs !== undefined) {
                config.slowMs = parseSlowMs(opts.slowMs, DEFAULT_SLOW_MS);
            }
            if (typeof opts.now === 'function') {
                config.now = opts.now;
            }
            return { slowMs: config.slowMs };
        },
        _stats: function () {
            return {
                activeRequests: activeRequests.size,
                dimmedTargets: targetDimState.size,
                errorCards: retryByCard.size,
                pendingToggles: pendingTogglesByEl.size
            };
        }
    };
})(window);
