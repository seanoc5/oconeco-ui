/**
 * Irreversible-action confirmation dialog (oconeco-ui#263, Gap G4, UI-FRS-03):
 * Shared, keyboard-accessible native <dialog> replacing browser window.confirm(), window.alert(),
 * and hx-confirm for irreversible or outward-facing actions (hard purge, permanent delete,
 * disabling an in-use key, sending email, publishing). Reversible actions must run immediately
 * with an Undo toast instead (policy P6).
 *
 * Load once in the layout with `css/confirm-dialog.css` and `oconeco/confirm-dialog :: dialog`
 * (if the template fragment is not rendered in the page, this script creates an identical
 * <dialog data-oc-confirm-dialog> lazily on first use).
 *
 * Declarative HTML attributes (no per-page JS needed):
 *   - `data-oconeco-confirm="<specific object and consequence>"` on an `hx-*` element, a `<form>`,
 *     a `<button type="submit">` inside a form, an `<a href>`, or a `<button type="button">`.
 *     Must name the exact object and consequence (never generic "Are you sure?").
 *     Modifier clicks (Ctrl/Meta/Shift/Alt) on confirm buttons/links and middle-clicks (`auxclick`)
 *     on confirm links still prompt and run the confirmed action in the current page; native
 *     listeners only defer to `htmx:confirm` when htmx has a live trigger listener for the event.
 *   - `data-oconeco-confirm-title="Delete corpus"`          (optional; default "Confirm action")
 *   - `data-oconeco-confirm-detail="142 documents..."`      (optional muted explanation line)
 *   - `data-oconeco-confirm-ok="Delete corpus"`             (optional right-button label; default "Confirm")
 *   - `data-oconeco-confirm-cancel="Cancel"`                (optional left-button label; default "Cancel")
 *   - `data-oconeco-confirm-kind="danger"|"primary"`        (optional; default "danger")
 *
 * Programmatic JS API:
 *   const ok = await OconecoConfirmDialog.confirm({
 *     title: 'Delete corpus',
 *     message: "Permanently delete corpus 'Elections 2024'? This cannot be undone.",
 *     detail: '142 documents will be removed.',
 *     confirmLabel: 'Delete corpus',
 *     cancelLabel: 'Cancel',
 *     kind: 'danger',
 *     triggerEl: buttonEl
 *   });
 *   // Shorthand: await OconecoConfirmDialog.confirm("Permanently delete ...?")
 *
 * Keyboard & accessibility:
 *   - Cancel sits on the left and receives default focus so accidental Enter never destroys data.
 *   - Destructive action button sits on the right (styled with oconeco/button).
 *   - Tab / Shift+Tab stays trapped inside the open <dialog>.
 *   - Escape closes ONLY the confirm dialog (never pops an underlying keymap layer such as an
 *     expanded table row) and restores focus to the triggering element.
 */
(function (global) {
    'use strict';

    if (global.__ocoConfirmDialogLoaded) { return; }
    global.__ocoConfirmDialogLoaded = true;

    var DEFAULT_TITLE = 'Confirm action';
    var DEFAULT_OK = 'Confirm';
    var DEFAULT_CANCEL = 'Cancel';
    var GENERIC_RE = /^\s*are\s+you\s+sure\s*[?!.]*\s*$/i;
    var FOCUSABLE_SELECTOR = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    var activeSession = null; // { dialog, resolve, triggerEl }
    var lastClickedSubmitter = null;
    var lastClickedAt = 0;

    var mountedDialogs = typeof WeakMap === 'function' ? new WeakMap() : null;
    var confirmedForms = typeof WeakSet === 'function' ? new WeakSet() : null;
    var confirmedClicks = typeof WeakSet === 'function' ? new WeakSet() : null;
    var htmxConfirmedEvents = typeof WeakSet === 'function' ? new WeakSet() : null;

    function isFocusable(el) {
        if (!el || !el.isConnected || el.disabled) { return false; }
        if (el.hidden) { return false; }
        var style = global.getComputedStyle ? global.getComputedStyle(el) : null;
        if (style && (style.display === 'none' || style.visibility === 'hidden')) { return false; }
        return true;
    }

    function dialogFocusables(dlg) {
        if (!dlg || !dlg.querySelectorAll) { return []; }
        var list = Array.prototype.slice.call(dlg.querySelectorAll(FOCUSABLE_SELECTOR));
        return list.filter(isFocusable);
    }

    function restoreFocus(el) {
        if (!el || !el.isConnected || typeof el.focus !== 'function') { return; }
        try {
            el.focus();
        } catch (e) {
            // Focus may fail if element became non-focusable or hidden; ignore safely.
        }
    }

    function setButtonLabel(btn, text) {
        if (!btn) { return; }
        var span = btn.querySelector('span');
        if (span) {
            span.textContent = text;
        } else {
            btn.textContent = text;
        }
    }

    function createFallbackDialog() {
        var id = 'oc-confirm-dialog';
        var dlg = document.createElement('dialog');
        dlg.id = id;
        dlg.className = 'oc-confirm-dialog p-0 m-auto bg-surface text-ink border border-line rounded-lg shadow-xl backdrop:bg-black/40';
        dlg.setAttribute('data-oc-confirm-dialog', '');
        dlg.setAttribute('aria-modal', 'true');
        dlg.setAttribute('aria-labelledby', id + '-title');
        dlg.setAttribute('aria-describedby', id + '-message');
        dlg.innerHTML =
            '<div class="oc-confirm-dialog__shell flex flex-col">' +
                '<div class="oc-confirm-dialog__header flex items-center gap-2 bg-band border-b border-line px-4 py-3">' +
                    '<span class="oc-confirm-dialog__icon text-bad" data-confirm-icon aria-hidden="true">' +
                        '<svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                            '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/>' +
                            '<line x1="12" y1="9" x2="12" y2="13"/>' +
                            '<line x1="12" y1="17" x2="12.01" y2="17"/>' +
                        '</svg>' +
                    '</span>' +
                    '<h2 id="' + id + '-title" class="oc-confirm-dialog__title text-base font-bold text-ink" data-confirm-title>' + DEFAULT_TITLE + '</h2>' +
                '</div>' +
                '<div class="oc-confirm-dialog__body px-4 py-3 text-sm text-ink">' +
                    '<p id="' + id + '-message" class="oc-confirm-dialog__message text-sm text-ink" data-confirm-message></p>' +
                    '<p class="oc-confirm-dialog__detail text-xs text-ink-muted" data-confirm-detail hidden></p>' +
                '</div>' +
                '<div class="oc-confirm-dialog__actions flex items-center justify-end gap-2 bg-surface-2 border-t border-hairline px-4 py-3">' +
                    '<span class="oc-confirm-dialog__cancel-slot" data-confirm-cancel-wrap>' +
                        '<button type="button" class="btn-secondary oc-confirm-dialog__cancel"><span>' + DEFAULT_CANCEL + '</span></button>' +
                    '</span>' +
                    '<span class="oc-confirm-dialog__confirm-slot" data-confirm-ok-wrap>' +
                        '<button type="button" class="btn-danger oc-confirm-dialog__confirm"><span>' + DEFAULT_OK + '</span></button>' +
                    '</span>' +
                '</div>' +
            '</div>';
        document.body.appendChild(dlg);
        return dlg;
    }

    function bindDialog(dlg) {
        if (mountedDialogs && mountedDialogs.has(dlg)) {
            return mountedDialogs.get(dlg);
        }

        var cancelBtn = dlg.querySelector('.oc-confirm-dialog__cancel, [data-confirm-cancel-wrap] button');
        var confirmBtn = dlg.querySelector('.oc-confirm-dialog__confirm, [data-confirm-ok-wrap] button');
        var titleEl = dlg.querySelector('[data-confirm-title]');
        var messageEl = dlg.querySelector('[data-confirm-message]');
        var detailEl = dlg.querySelector('[data-confirm-detail]');
        var iconEl = dlg.querySelector('[data-confirm-icon]');

        var onCancelClick = function () {
            finishSession(false);
        };
        var onConfirmClick = function () {
            finishSession(true);
        };
        var onBackdropClick = function (event) {
            if (event.target !== dlg) { return; }
            var rect = dlg.getBoundingClientRect();
            var inside = rect.width > 0 && rect.height > 0 &&
                event.clientX >= rect.left && event.clientX <= rect.right &&
                event.clientY >= rect.top && event.clientY <= rect.bottom;
            if (!inside) {
                finishSession(false);
            }
        };
        // Handle Escape and Tab inside the modal <dialog> before Escape reaches window's
        // keymap.escape listener (same pattern as keymap.js's ? help dialog, PR #362) so
        // closing this confirm dialog never also pops an outer layer (e.g. an expanded row).
        var onKeydown = function (event) { // keymap-exempt: modal dialog Escape isolation and Tab focus trap
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                finishSession(false);
                return;
            }
            if (event.key === 'Tab') {
                var items = dialogFocusables(dlg);
                if (!items.length) {
                    event.preventDefault();
                    return;
                }
                var first = items[0];
                var last = items[items.length - 1];
                var current = document.activeElement;
                if (event.shiftKey) {
                    if (current === first || !dlg.contains(current)) {
                        event.preventDefault();
                        last.focus();
                    }
                } else {
                    if (current === last || !dlg.contains(current)) {
                        event.preventDefault();
                        first.focus();
                    }
                }
            }
        };
        var onNativeCancel = function (event) {
            event.preventDefault();
            finishSession(false);
        };
        var onNativeClose = function () {
            // A queued 'close' event from a prior session can fire asynchronously after a new
            // session has already re-opened the same <dialog>; only clean up when still closed.
            if (!dlg.open && activeSession && activeSession.dialog === dlg) {
                finishSession(false);
            }
        };

        if (cancelBtn) { cancelBtn.addEventListener('click', onCancelClick); }
        if (confirmBtn) { confirmBtn.addEventListener('click', onConfirmClick); }
        dlg.addEventListener('click', onBackdropClick);
        dlg.addEventListener('keydown', onKeydown); // keymap-exempt: modal dialog Escape isolation and Tab focus trap
        dlg.addEventListener('cancel', onNativeCancel);
        dlg.addEventListener('close', onNativeClose);

        var handle = {
            dialog: dlg,
            cancelBtn: cancelBtn,
            confirmBtn: confirmBtn,
            titleEl: titleEl,
            messageEl: messageEl,
            detailEl: detailEl,
            iconEl: iconEl,
            destroy: function () {
                if (cancelBtn) { cancelBtn.removeEventListener('click', onCancelClick); }
                if (confirmBtn) { confirmBtn.removeEventListener('click', onConfirmClick); }
                dlg.removeEventListener('click', onBackdropClick);
                dlg.removeEventListener('keydown', onKeydown);
                dlg.removeEventListener('cancel', onNativeCancel);
                dlg.removeEventListener('close', onNativeClose);
                if (mountedDialogs && mountedDialogs.get(dlg) === handle) {
                    mountedDialogs.delete(dlg);
                }
            }
        };

        if (mountedDialogs) {
            mountedDialogs.set(dlg, handle);
        }
        return handle;
    }

    function ensureDialog() {
        var existing = document.querySelector('dialog[data-oc-confirm-dialog]');
        var dlg = existing || createFallbackDialog();
        return bindDialog(dlg);
    }

    function closeDialogElement(dlg) {
        if (!dlg) { return; }
        if (typeof dlg.close === 'function' && dlg.open) {
            try {
                dlg.close();
            } catch (e) {
                dlg.removeAttribute('open');
            }
        } else {
            dlg.removeAttribute('open');
        }
    }

    function finishSession(confirmed) {
        if (!activeSession) { return; }
        var session = activeSession;
        activeSession = null;
        closeDialogElement(session.dialog);
        restoreFocus(session.triggerEl);
        session.resolve(Boolean(confirmed));
    }

    function normalizeOptions(messageOrOptions, extraOptions) {
        var opts = {};
        if (typeof messageOrOptions === 'string') {
            opts = Object.assign({}, extraOptions || {}, { message: messageOrOptions });
        } else if (messageOrOptions && typeof messageOrOptions === 'object') {
            opts = Object.assign({}, messageOrOptions);
        }
        return opts;
    }

    function openConfirm(messageOrOptions, extraOptions) {
        var opts = normalizeOptions(messageOrOptions, extraOptions);
        var message = typeof opts.message === 'string' ? opts.message.trim() : '';
        if (!message) {
            if (global.console && console.error) {
                console.error('OconecoConfirmDialog: a specific message naming the object and consequence is required.');
            }
            return Promise.resolve(false);
        }
        if (GENERIC_RE.test(message) && global.console && console.warn) {
            console.warn('OconecoConfirmDialog: avoid generic "Are you sure?" messages; name the exact object and consequence.');
        }

        // Cancel any previously open confirm session cleanly before opening the new one.
        if (activeSession) {
            finishSession(false);
        }

        var handle = ensureDialog();
        var dlg = handle.dialog;
        var kind = opts.kind === 'primary' ? 'primary' : 'danger';
        var title = (typeof opts.title === 'string' && opts.title.trim()) ? opts.title.trim() : DEFAULT_TITLE;
        var detail = (typeof opts.detail === 'string' && opts.detail.trim()) ? opts.detail.trim() : '';
        var confirmLabel = (typeof opts.confirmLabel === 'string' && opts.confirmLabel.trim()) ? opts.confirmLabel.trim() : DEFAULT_OK;
        var cancelLabel = (typeof opts.cancelLabel === 'string' && opts.cancelLabel.trim()) ? opts.cancelLabel.trim() : DEFAULT_CANCEL;
        var triggerEl = opts.triggerEl || document.activeElement || null;

        if (handle.titleEl) { handle.titleEl.textContent = title; }
        if (handle.messageEl) { handle.messageEl.textContent = message; }
        if (handle.detailEl) {
            if (detail) {
                handle.detailEl.textContent = detail;
                handle.detailEl.hidden = false;
            } else {
                handle.detailEl.textContent = '';
                handle.detailEl.hidden = true;
            }
        }
        if (handle.iconEl) {
            handle.iconEl.hidden = (kind !== 'danger');
        }
        if (handle.cancelBtn) {
            setButtonLabel(handle.cancelBtn, cancelLabel);
        }
        if (handle.confirmBtn) {
            setButtonLabel(handle.confirmBtn, confirmLabel);
            handle.confirmBtn.classList.remove('btn-danger', 'btn-primary');
            handle.confirmBtn.classList.add(kind === 'primary' ? 'btn-primary' : 'btn-danger');
        }

        return new Promise(function (resolve) {
            activeSession = {
                dialog: dlg,
                resolve: resolve,
                triggerEl: triggerEl
            };
            if (!dlg.open) {
                if (typeof dlg.showModal === 'function') {
                    try {
                        dlg.showModal();
                    } catch (e) {
                        dlg.setAttribute('open', '');
                    }
                } else {
                    dlg.setAttribute('open', '');
                }
            }
            // Cancel is always focused by default so accidental Enter never destroys data.
            if (handle.cancelBtn && typeof handle.cancelBtn.focus === 'function') {
                handle.cancelBtn.focus();
            }
        });
    }

    function close() {
        finishSession(false);
    }

    function isOpen() {
        return Boolean(activeSession && activeSession.dialog && activeSession.dialog.open);
    }

    // ---- Runtime HTMX ownership checks (evidence over attribute guessing) ----
    function isHtmxDisabled(el) {
        if (!el || !el.closest) { return false; }
        var selector = (global.htmx && global.htmx.config && global.htmx.config.disableSelector)
            || '[hx-disable], [data-hx-disable]';
        try {
            return Boolean(el.closest(selector));
        } catch (e) {
            return Boolean(el.closest('[hx-disable], [data-hx-disable]'));
        }
    }

    function isHandledByHtmx(el, eventType, evt) {
        // Defer to htmx:confirm only with live runtime evidence that htmx is loaded, enabled on
        // this element, has an active HTTP/boost trigger listener for this exact event type on el,
        // and will not ignore this event. On any uncertainty, return false so the native listener
        // asks (asking twice is acceptable; running unconfirmed is not).
        if (!global.htmx || !el || !el.isConnected) { return false; }
        if (document.body && !document.body.contains(el)) { return false; }
        if (isHtmxDisabled(el)) { return false; }

        var data = el['htmx-internal-data'];
        if (!data || (!data.verb && !data.boosted)) { return false; }

        // htmx skips Ctrl/Meta clicks on boosted anchors (ignoreBoostedAnchorCtrlClick) and
        // modifier clicks on links can otherwise open new tabs/windows/downloads unconfirmed.
        if (el.tagName === 'A' && eventType === 'click' && evt &&
            (evt.ctrlKey || evt.metaKey || evt.shiftKey || evt.altKey)) {
            return false;
        }

        if (data.triggeredOnce) { return false; }

        var infos = data.listenerInfos;
        if (!Array.isArray(infos) || !infos.length) { return false; }
        for (var i = 0; i < infos.length; i++) {
            var info = infos[i];
            if (info && info.trigger === eventType && info.on === el) {
                return true;
            }
        }
        return false;
    }

    // True when the element's hx-trigger gives its submit trigger a delay: or throttle: modifier.
    // htmx then raises htmx:confirm later than the click, so a click-time mark cannot cover it.
    function hasDelayedSubmitTrigger(el) {
        if (!el || !el.getAttribute) { return false; }
        var raw = el.getAttribute('hx-trigger') || el.getAttribute('data-hx-trigger') || '';
        if (!raw) { return false; }
        // Drop [filter] expressions so commas/colons inside them cannot split or fake a modifier.
        var specs = raw.replace(/\[[^\]]*\]/g, '').split(',');
        for (var i = 0; i < specs.length; i++) {
            var tokens = specs[i].trim().split(/\s+/);
            if (tokens[0] !== 'submit') { continue; }
            for (var j = 1; j < tokens.length; j++) {
                if (/^(delay|throttle):/.test(tokens[j])) { return true; }
            }
        }
        return false;
    }

    function readAttr(primary, fallback, name) {
        if (primary && primary.getAttribute) {
            var v = primary.getAttribute(name);
            if (v !== null && v !== '') { return v; }
        }
        if (fallback && fallback !== primary && fallback.getAttribute) {
            var fv = fallback.getAttribute(name);
            if (fv !== null && fv !== '') { return fv; }
        }
        return '';
    }

    function readConfirmSpec(primary, fallback, allowAncestor) {
        var candidates = [];
        if (primary) { candidates.push(primary); }
        if (fallback && fallback !== primary) { candidates.push(fallback); }

        for (var i = 0; i < candidates.length; i++) {
            var el = candidates[i];
            if (!el || !el.getAttribute) { continue; }
            if (el.closest && el.closest('[data-oc-confirm-dialog]')) { return null; }
            if (el.hasAttribute('data-no-oconeco-confirm')) { return null; }
            if (el.hasAttribute('data-oconeco-confirm')) {
                return {
                    sourceEl: el,
                    message: el.getAttribute('data-oconeco-confirm') || '',
                    title: readAttr(el, fallback, 'data-oconeco-confirm-title'),
                    detail: readAttr(el, fallback, 'data-oconeco-confirm-detail'),
                    confirmLabel: readAttr(el, fallback, 'data-oconeco-confirm-ok'),
                    cancelLabel: readAttr(el, fallback, 'data-oconeco-confirm-cancel'),
                    kind: readAttr(el, fallback, 'data-oconeco-confirm-kind') || 'danger'
                };
            }
        }

        if (allowAncestor && primary && primary.closest) {
            var ancestor = primary.closest('[data-oconeco-confirm]:not(form)');
            if (ancestor && !primary.closest('[data-no-oconeco-confirm]') && !primary.closest('[data-oc-confirm-dialog]')) {
                return {
                    sourceEl: ancestor,
                    message: ancestor.getAttribute('data-oconeco-confirm') || '',
                    title: ancestor.getAttribute('data-oconeco-confirm-title') || '',
                    detail: ancestor.getAttribute('data-oconeco-confirm-detail') || '',
                    confirmLabel: ancestor.getAttribute('data-oconeco-confirm-ok') || '',
                    cancelLabel: ancestor.getAttribute('data-oconeco-confirm-cancel') || '',
                    kind: ancestor.getAttribute('data-oconeco-confirm-kind') || 'danger'
                };
            }
        }
        return null;
    }

    function isFormSubmitButton(btn) {
        if (!btn || !btn.form) { return false; }
        if (btn.tagName === 'INPUT') {
            var it = (btn.getAttribute('type') || '').toLowerCase();
            return it === 'submit' || it === 'image';
        }
        if (btn.tagName === 'BUTTON') {
            var bt = (btn.getAttribute('type') || 'submit').toLowerCase();
            return bt === 'submit';
        }
        return false;
    }

    function promptLinkClick(link, e) {
        if (confirmedClicks && confirmedClicks.has(link)) {
            return true;
        }
        var linkSpec = readConfirmSpec(link, null);
        if (!linkSpec) { return false; }
        e.preventDefault();
        e.stopImmediatePropagation();
        openConfirm({
            message: linkSpec.message,
            title: linkSpec.title,
            detail: linkSpec.detail,
            confirmLabel: linkSpec.confirmLabel,
            cancelLabel: linkSpec.cancelLabel,
            kind: linkSpec.kind,
            triggerEl: link
        }).then(function (ok) {
            if (!ok || !link.isConnected) { return; }
            if (confirmedClicks) { confirmedClicks.add(link); }
            try {
                link.click();
            } finally {
                if (confirmedClicks) { confirmedClicks.delete(link); }
            }
        });
        return true;
    }

    function promptFormSubmit(form, submitter, e) {
        if (confirmedForms && confirmedForms.has(form)) {
            return true;
        }
        var spec = readConfirmSpec(submitter, form);
        if (!spec) { return false; }
        e.preventDefault();
        e.stopImmediatePropagation();
        var focusTarget = (submitter && isFocusable(submitter)) ? submitter
            : (document.activeElement && isFocusable(document.activeElement) ? document.activeElement : form);

        openConfirm({
            message: spec.message,
            title: spec.title,
            detail: spec.detail,
            confirmLabel: spec.confirmLabel,
            cancelLabel: spec.cancelLabel,
            kind: spec.kind,
            triggerEl: focusTarget
        }).then(function (ok) {
            if (!ok || !form.isConnected) { return; }
            if (confirmedForms) { confirmedForms.add(form); }
            try {
                if (typeof form.requestSubmit === 'function') {
                    if (submitter && submitter.isConnected && submitter.form === form) {
                        form.requestSubmit(submitter);
                    } else {
                        form.requestSubmit();
                    }
                } else {
                    form.submit();
                }
            } finally {
                if (confirmedForms) { confirmedForms.delete(form); }
            }
        });
        return true;
    }

    // ---- Delegated capture-phase click listener (links, plain buttons, submitter tracking) ----
    document.addEventListener('click', function (e) {
        if (e.target && e.target.closest && e.target.closest('[data-oc-confirm-dialog]')) {
            return;
        }
        var btn = e.target && e.target.closest ? e.target.closest('button, input[type="submit"], input[type="image"]') : null;
        if (btn && btn.form) {
            lastClickedSubmitter = btn;
            lastClickedAt = Date.now();
        }
        if (e.defaultPrevented || e.button !== 0) {
            return;
        }

        // Link with data-oconeco-confirm: modifier clicks (Ctrl/Meta/Shift/Alt) are never
        // exempted; confirming navigates in the current page rather than opening unconfirmed tabs.
        var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (link) {
            if (confirmedClicks && confirmedClicks.has(link)) {
                return;
            }
            if (!isHandledByHtmx(link, 'click', e)) {
                promptLinkClick(link, e);
            }
            return;
        }

        // Standalone button (not a form submitter) with data-oconeco-confirm: always ask on any
        // primary click (including Ctrl/Meta/Shift/Alt) unless htmx actively handles this click.
        if (btn && !isFormSubmitButton(btn)) {
            if (confirmedClicks && confirmedClicks.has(btn)) {
                return;
            }
            if (!isHandledByHtmx(btn, 'click', e)) {
                var btnSpec = readConfirmSpec(btn, null);
                if (!btnSpec) { return; }
                e.preventDefault();
                e.stopImmediatePropagation();
                openConfirm({
                    message: btnSpec.message,
                    title: btnSpec.title,
                    detail: btnSpec.detail,
                    confirmLabel: btnSpec.confirmLabel,
                    cancelLabel: btnSpec.cancelLabel,
                    kind: btnSpec.kind,
                    triggerEl: btn
                }).then(function (ok) {
                    if (!ok || !btn.isConnected) { return; }
                    if (confirmedClicks) { confirmedClicks.add(btn); }
                    try {
                        btn.click();
                    } finally {
                        if (confirmedClicks) { confirmedClicks.delete(btn); }
                    }
                });
            }
            return;
        }

        // Form submit button that carries data-oconeco-confirm itself: ask on click, before any
        // other click listener on the button can act (a handler that calls preventDefault() and
        // fetch() never raises a submit event, so the submit-time prompt would never run).
        // Form-level attributes still ask at submit time. Confirming re-clicks the button with the
        // button and its form marked confirmed, so the native submit (submitter name/value and
        // validation) passes without a second prompt. The marks only live for that synchronous
        // re-click, so only a form whose htmx submit is delayed or throttled (hx-trigger="submit
        // delay:..."/throttle:...) is left to htmx:confirm: htmx raises it after the marks are gone
        // and would ask a second time. A button there that has its own click handler must call
        // OconecoConfirmDialog.confirm() itself. An undelayed htmx form asks here: asking twice is
        // acceptable, running unconfirmed is not.
        if (btn && isFormSubmitButton(btn) && btn.hasAttribute('data-oconeco-confirm') &&
            !isHandledByHtmx(btn, 'click', e) &&
            !(isHandledByHtmx(btn.form, 'submit', e) && hasDelayedSubmitTrigger(btn.form))) {
            if ((confirmedClicks && confirmedClicks.has(btn)) ||
                (confirmedForms && confirmedForms.has(btn.form))) {
                return;
            }
            var subForm = btn.form;
            var subMethod = (btn.getAttribute('formmethod') || subForm.getAttribute('method') || '').toLowerCase();
            if (subMethod === 'dialog') { return; }
            var subSpec = readConfirmSpec(btn, subForm);
            if (!subSpec) { return; }
            e.preventDefault();
            e.stopImmediatePropagation();
            // Native validation would stop a plain submit before any prompt; keep that order.
            if (!subForm.noValidate && !btn.formNoValidate &&
                typeof subForm.checkValidity === 'function' && !subForm.checkValidity()) {
                if (typeof subForm.reportValidity === 'function') { subForm.reportValidity(); }
                return;
            }
            // A data-form-validate form sets noValidate and validates at submit; do the same check now
            // (inline errors, summary, focus) so an invalid form never gets the question. Optional hook.
            if (window.formValidate && typeof window.formValidate.allowsSubmit === 'function' &&
                !window.formValidate.allowsSubmit(subForm, btn)) {
                return;
            }
            openConfirm({
                message: subSpec.message,
                title: subSpec.title,
                detail: subSpec.detail,
                confirmLabel: subSpec.confirmLabel,
                cancelLabel: subSpec.cancelLabel,
                kind: subSpec.kind,
                triggerEl: btn
            }).then(function (ok) {
                if (!ok || !btn.isConnected || !subForm.isConnected) { return; }
                if (confirmedClicks) { confirmedClicks.add(btn); }
                if (confirmedForms) { confirmedForms.add(subForm); }
                try {
                    btn.click();
                } finally {
                    if (confirmedClicks) { confirmedClicks.delete(btn); }
                    if (confirmedForms) { confirmedForms.delete(subForm); }
                }
            });
        }
    }, true);

    // Middle-click (auxclick, button === 1) opens <a href> in a new tab without firing 'click'
    // or htmx:confirm; intercept it and ask in the current page instead (leave right-click alone).
    document.addEventListener('auxclick', function (e) {
        if (e.defaultPrevented || e.button !== 1) { return; }
        if (e.target && e.target.closest && e.target.closest('[data-oc-confirm-dialog]')) {
            return;
        }
        var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!link) { return; }
        promptLinkClick(link, e);
    }, true);

    // Bubble-phase backstop for links: if capture deferred to htmx yet htmx neither prevented
    // default nor raised htmx:confirm (e.g. filtered trigger on a hash link), still ask.
    document.addEventListener('click', function (e) {
        if (e.defaultPrevented || e.button !== 0) { return; }
        if (htmxConfirmedEvents && htmxConfirmedEvents.has(e)) { return; }
        if (e.target && e.target.closest && e.target.closest('[data-oc-confirm-dialog]')) {
            return;
        }
        var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
        if (!link) { return; }
        promptLinkClick(link, e);
    });

    // ---- Delegated capture-phase submit listener (standard and non-HTMX-handled forms) ----
    // Capture phase ensures confirm runs BEFORE bubble-phase submit listeners such as busy-dialog.js.
    document.addEventListener('submit', function (e) {
        if (e.defaultPrevented) { return; }
        var form = e.target;
        if (!form || form.tagName !== 'FORM') { return; }
        var submitter = e.submitter || null;
        var method = (submitter && submitter.getAttribute('formmethod')) || form.getAttribute('method');
        if (method && method.toLowerCase() === 'dialog') { return; }

        if (confirmedForms && confirmedForms.has(form)) {
            return;
        }

        // Only defer to htmx:confirm when htmx has an active submit listener on this form.
        if (isHandledByHtmx(form, 'submit', e)) { return; }

        promptFormSubmit(form, submitter, e);
    }, true);

    // Bubble-phase backstop for forms: if capture deferred to htmx yet htmx neither prevented
    // default nor raised htmx:confirm, intercept before native submission runs.
    document.addEventListener('submit', function (e) {
        if (e.defaultPrevented) { return; }
        if (htmxConfirmedEvents && htmxConfirmedEvents.has(e)) { return; }
        var form = e.target;
        if (!form || form.tagName !== 'FORM') { return; }
        var submitter = e.submitter || null;
        var method = (submitter && submitter.getAttribute('formmethod')) || form.getAttribute('method');
        if (method && method.toLowerCase() === 'dialog') { return; }
        promptFormSubmit(form, submitter, e);
    });

    // ---- HTMX integration: intercept htmx:confirm cleanly (zero window.confirm calls) ----
    document.addEventListener('htmx:confirm', function (e) {
        if (e.defaultPrevented) { return; }
        var detail = e.detail || {};
        var elt = detail.elt || e.target;
        if (!elt) { return; }

        if (detail.triggeringEvent && htmxConfirmedEvents) {
            htmxConfirmedEvents.add(detail.triggeringEvent);
        }

        // If the user just confirmed this element in our capture-phase handler (for example, a
        // Ctrl-click or middle-click on a boosted link), proceed immediately without asking twice.
        if ((confirmedClicks && confirmedClicks.has(elt)) || (confirmedForms && confirmedForms.has(elt))) {
            e.preventDefault();
            if (typeof detail.issueRequest === 'function') {
                detail.issueRequest(true);
            }
            return;
        }

        var submitter = (detail.triggeringEvent && detail.triggeringEvent.submitter) || null;
        if (!submitter && lastClickedSubmitter && (Date.now() - lastClickedAt) < 1000 &&
            elt.tagName === 'FORM' && lastClickedSubmitter.form === elt) {
            submitter = lastClickedSubmitter;
            lastClickedSubmitter = null;
        }
        if (lastClickedSubmitter && (Date.now() - lastClickedAt) >= 1000) {
            lastClickedSubmitter = null;
        }

        var spec = readConfirmSpec(submitter || elt, elt, true);
        if (!spec) { return; }

        e.preventDefault();
        var focusTarget = (submitter && isFocusable(submitter)) ? submitter
            : (isFocusable(elt) ? elt : document.activeElement);

        openConfirm({
            message: spec.message,
            title: spec.title,
            detail: spec.detail,
            confirmLabel: spec.confirmLabel,
            cancelLabel: spec.cancelLabel,
            kind: spec.kind,
            triggerEl: focusTarget
        }).then(function (ok) {
            if (!ok) { return; }
            if (typeof detail.issueRequest === 'function') {
                detail.issueRequest(true);
            }
        });
    });

    // ---- HTMX swap cleanup (zero leaked listeners or detached element references) ----
    function destroyDialogsInSubtree(el) {
        if (!el) { return; }
        if (el.matches && el.matches('dialog[data-oc-confirm-dialog]')) {
            if (activeSession && activeSession.dialog === el) {
                finishSession(false);
            }
            if (mountedDialogs && mountedDialogs.has(el)) {
                mountedDialogs.get(el).destroy();
            }
        }
        if (el.querySelectorAll) {
            el.querySelectorAll('dialog[data-oc-confirm-dialog]').forEach(function (dlg) {
                if (activeSession && activeSession.dialog === dlg) {
                    finishSession(false);
                }
                if (mountedDialogs && mountedDialogs.has(dlg)) {
                    mountedDialogs.get(dlg).destroy();
                }
            });
        }
    }

    document.addEventListener('htmx:beforeCleanupElement', function (e) {
        var el = (e.detail && e.detail.elt) || e.target;
        if (!el) { return; }
        if (lastClickedSubmitter && el.contains && el.contains(lastClickedSubmitter)) {
            lastClickedSubmitter = null;
        }
        if (activeSession && activeSession.triggerEl && el.contains && el.contains(activeSession.triggerEl)) {
            activeSession.triggerEl = null;
        }
        destroyDialogsInSubtree(el);
    });

    window.addEventListener('pageshow', function () {
        if (activeSession) {
            finishSession(false);
        }
    });

    global.OconecoConfirmDialog = {
        confirm: openConfirm,
        close: close,
        isOpen: isOpen
    };
})(window);
