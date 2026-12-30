/**
 * frame.js -- collapse the left menu to an icon rail, and focus mode (oconeco-ui#196, #273).
 * Markup contract and full rules: templates/oconeco/frame.html (fragment comment). Styling: frame.css.
 *
 * Load full view, auto-focus on work:
 *   - Left menu collapse (oc-frame-collapsed, pref frame.sidebar) persists per user on the server
 *     and is rendered on <html> before first paint.
 *   - Focus mode (oc-frame-focus) is per-page: pages load in full view (normal sidebar + right
 *     helper rail), and focus activates on demand — either manually (Focus button / Ctrl+Shift+\)
 *     or automatically on meaningful work triggers (data-frame-focus-on="drill" | "select" | "work")
 *     according to the user's saved Auto-focus preference:
 *       frame.autofocus        open=true  -> Narrow (lg+ when main width < 1100 px)
 *       frame.autofocus.always open=true  -> Always (any desktop width lg+)
 *       frame.autofocus        open=false -> Off (manual only)
 *       nothing saved (default)           -> Off: a first-time user is never auto-focused (oconeco-ui#341)
 *   - A full-page `drill` click carries focus across that single navigation via a one-shot
 *     sessionStorage handoff (consumed on arrival); reloading or navigating normally loads full view.
 *   - Auxiliary panels marked `data-focus-collapse` fold visually while focus is on and restore
 *     their prior open/closed state on exit without writing to panel-prefs.
 *
 * Focus mode is a CSS overlay. It never rewrites frame.sidebar or any panel's saved state, so
 * leaving focus restores exactly what was there, including a menu that was already collapsed.
 *
 * Desktop only (lg, 64rem): below that the menu is the drawer and every control here is a no-op.
 * Keys (registered with keymap.js): Ctrl+\ collapses/expands the menu; Ctrl+Shift+\ toggles focus.
 * Esc never leaves focus mode: Esc closes layers only.
 */
(function () {
    'use strict';
    if (window.oconecoFrameLoaded) return; // fand-app re-runs scripts inside a swapped <main>
    window.oconecoFrameLoaded = true;

    var LG = '(min-width: 64rem)';
    var ROOT = document.documentElement;
    var CLS_COLLAPSED = 'oc-frame-collapsed';
    var CLS_FOCUS = 'oc-frame-focus';
    var CLS_AUTO = 'oc-frame-auto';
    var DEFAULT_AUTO_MAX = 1100;
    var DRILL_HANDOFF_MS = 15000;

    var KEY_ORIGIN = 'oconeco.frame.autoorigin';
    var KEY_NOAUTO = 'oconeco.frame.noauto:';
    var KEY_STATE = 'oconeco.frame.state';
    var KEY_DRILL = 'oconeco.frame.drill';

    var autoEntered = false;
    var pendingAutoFold = false;

    function isLarge() { return window.matchMedia(LG).matches; }
    function isCollapsed() { return ROOT.classList.contains(CLS_COLLAPSED); }
    function isFocus() { return ROOT.classList.contains(CLS_FOCUS); }
    function store() { try { return window.sessionStorage; } catch (e) { return null; } }

    function csrfHeaders() {
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        var headers = { 'Content-Type': 'application/json' };
        if (tokenEl && headerEl) headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        return headers;
    }

    // Mirror of this browser session's own saved frame preferences (frame.sidebar, frame.autofocus,
    // frame.autofocus.always), so a page restored from bfcache re-syncs what a later page changed.
    function readMirror() {
        var st = store();
        try { return (st && JSON.parse(st.getItem(KEY_STATE) || 'null')) || {}; } catch (e) { return {}; }
    }
    function mirror(panelId, open) {
        var st = store();
        if (!st) return;
        try {
            var m = readMirror();
            m[panelId] = open;
            st.setItem(KEY_STATE, JSON.stringify(m));
        } catch (e) { /* private window */ }
    }

    function save(panelId, open) {
        mirror(panelId, open);
        var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
        if (!meta || !meta.content) return;
        fetch(meta.content, {
            method: 'PUT', keepalive: true, credentials: 'same-origin', headers: csrfHeaders(),
            body: JSON.stringify({ panelId: panelId, open: open })
        }).catch(function () { /* a lost save only costs the remembered preference */ });
    }

    // One-shot carry-over across a full-page drill click: consumed once on arrival so reloading or
    // navigating elsewhere always loads in full view. Ignored for same-document #hash links.
    function writeDrillHandoff(targetUrl) {
        var st = store();
        if (!st) return;
        try {
            var u = new URL(targetUrl, location.href);
            if (u.pathname === location.pathname && u.search === location.search) return;
            st.setItem(KEY_DRILL, JSON.stringify({ to: u.pathname + u.search, from: location.pathname, ts: Date.now() }));
        } catch (e) { /* private window or unparseable href */ }
    }
    function consumeDrillHandoff() {
        var st = store();
        if (!st) return null;
        try {
            var raw = st.getItem(KEY_DRILL);
            if (!raw) return null;
            st.removeItem(KEY_DRILL);
            var data = JSON.parse(raw);
            if (!data || data.to !== (location.pathname + location.search)) return null;
            if (typeof data.ts === 'number' && (Date.now() - data.ts) > DRILL_HANDOFF_MS) return null;
            return data;
        } catch (e) { return null; }
    }

    // Consume any one-shot drill handoff immediately (before DOMContentLoaded) to avoid layout flash.
    (function applyDrillOnLoad() {
        var handoff = consumeDrillHandoff();
        if (handoff && isLarge()) {
            autoEntered = true;
            ROOT.classList.add(CLS_FOCUS, CLS_AUTO);
            pendingAutoFold = true;
            var st = store();
            try { if (st && handoff.from) st.setItem(KEY_ORIGIN, handoff.from); } catch (e) { /* ignore */ }
        }
    })();

    // ---- auxiliary panels marked data-focus-collapse (oconeco-ui#273) ------------------------
    function panelParts(el) {
        if (!el) return null;
        if (el.tagName === 'DETAILS') return { kind: 'details', el: el };
        var section = el.matches('[data-panel]') ? el : el.querySelector('[data-panel]');
        if (!section) return null;
        var toggle = section.querySelector('[data-panel-toggle]');
        var bodyId = toggle ? toggle.getAttribute('aria-controls') : null;
        var body = (bodyId && document.getElementById(bodyId)) || section.querySelector('[data-panel-body]');
        if (!toggle || !body) return null;
        return { kind: 'panel', el: section, toggle: toggle, body: body };
    }

    function foldAuxiliaryPanels() {
        document.querySelectorAll('[data-focus-collapse]').forEach(function (node) {
            var p = panelParts(node);
            if (!p) return;
            if (p.kind === 'details') {
                if (p.el.open) {
                    p.el.open = false;
                    p.el.setAttribute('data-oc-focus-folded', 'true');
                }
            } else if (p.toggle.getAttribute('aria-expanded') === 'true' && !p.body.hidden) {
                p.body.hidden = true;
                p.toggle.setAttribute('aria-expanded', 'false');
                p.el.setAttribute('data-oc-focus-folded', 'true');
            }
        });
    }

    function restoreAuxiliaryPanels() {
        document.querySelectorAll('[data-oc-focus-folded="true"]').forEach(function (node) {
            node.removeAttribute('data-oc-focus-folded');
            var p = panelParts(node);
            if (!p) return;
            if (p.kind === 'details') {
                p.el.open = true;
            } else {
                p.body.hidden = false;
                p.toggle.setAttribute('aria-expanded', 'true');
            }
        });
    }

    // If the user explicitly toggles a focus-folded panel while in focus mode, stop tracking it so
    // exiting focus mode does not undo their manual choice.
    document.addEventListener('oconeco:panel-toggle', function (event) {
        var el = event.target && event.target.closest ? event.target.closest('[data-oc-focus-folded]') : null;
        if (el) el.removeAttribute('data-oc-focus-folded');
    });
    document.addEventListener('toggle', function (event) {
        var el = event.target;
        if (el && el.tagName === 'DETAILS' && el.hasAttribute('data-oc-focus-folded') && el.open) {
            el.removeAttribute('data-oc-focus-folded');
        }
    }, true);

    // ---- control sync -----------------------------------------------------------------------
    function keyHint(which) {
        var seq = which === 'frame.sidebar' ? '$mod+Backslash' : '$mod+Shift+Backslash';
        var shown = window.keymap && window.keymap.formatKeySeq ? window.keymap.formatKeySeq(seq) : seq;
        return ' (' + shown.replace('Backslash', '\\') + ')';
    }

    function sync() {
        var collapsed = isCollapsed();
        var focus = isFocus();
        document.querySelectorAll('[data-frame="toggle"]').forEach(function (b) {
            b.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            b.setAttribute('data-frame-tip', collapsed ? 'Expand menu' + keyHint('frame.sidebar') : 'Collapse menu' + keyHint('frame.sidebar'));
        });
        document.querySelectorAll('[data-frame="focus-toggle"]').forEach(function (b) {
            b.setAttribute('aria-pressed', focus ? 'true' : 'false');
        });
        hideTip();
    }

    function fire(what, value) {
        document.dispatchEvent(new CustomEvent('oconeco:frame-change', { detail: { what: what, value: value } }));
    }

    function setCollapsed(collapsed) {
        if (!isLarge() || isFocus() || collapsed === isCollapsed()) return;
        ROOT.classList.toggle(CLS_COLLAPSED, collapsed);
        save('frame.sidebar', !collapsed);
        sync();
        fire('sidebar', collapsed);
    }

    function isElementHidden(el) {
        if (!el || el === document.body || el === ROOT) return false;
        if (!document.contains(el)) return true;
        return el.getClientRects().length === 0;
    }

    function setFocus(on, auto, fromControl) {
        if (!isLarge() || on === isFocus()) return;
        var active = document.activeElement;
        if (on) {
            autoEntered = !!auto;
            if (auto) rememberOrigin();
            else clearSuppression(); // turning focus on by hand re-arms auto entry
            ROOT.classList.add(CLS_FOCUS);
            ROOT.classList.toggle(CLS_AUTO, autoEntered);
            foldAuxiliaryPanels();
        } else {
            if (autoEntered) suppressAuto();
            autoEntered = false;
            ROOT.classList.remove(CLS_FOCUS, CLS_AUTO);
            restoreAuxiliaryPanels();
        }
        sync();
        // Entering/exiting focus mode hides the clicked control (display: none) and/or the
        // sidebar/details/folded panels. Hand focus to the opposite focus control whenever the
        // toggle button was used or the previously focused element became hidden, while leaving
        // focus untouched on visible main-area controls (e.g. auto-focus on a workspace input).
        if (fromControl || isElementHidden(active)) {
            var nextFocus = document.querySelector(on ? '[data-frame="focus-exit"]' : '[data-frame="focus-toggle"]');
            if (nextFocus && typeof nextFocus.focus === 'function') nextFocus.focus();
        }
        fire('focus', on);
    }

    // pageshow with persisted=true: the page returned from the back/forward cache. Always return
    // it to full view (clearing any stale focus classes/folds) and replay saved prefs (sidebar +
    // auto-focus mode) changed on later pages.
    function resync() {
        var m = readMirror();
        if ('frame.sidebar' in m) ROOT.classList.toggle(CLS_COLLAPSED, m['frame.sidebar'] === false);
        if (isFocus()) {
            ROOT.classList.remove(CLS_FOCUS, CLS_AUTO);
            restoreAuxiliaryPanels();
        }
        autoEntered = false;
        if ('frame.autofocus' in m || 'frame.autofocus.always' in m) {
            var mode = m['frame.autofocus'] === false ? 'off'
                : (m['frame.autofocus.always'] === true ? 'always'
                : (m['frame.autofocus'] === true ? 'narrow' : 'off'));
            document.querySelectorAll('[data-frame="autofocus-mode"]').forEach(function (sel) { sel.value = mode; });
            document.querySelectorAll('[data-frame="autofocus"]').forEach(function (box) { box.checked = mode !== 'off'; });
        }
        sync();
    }
    window.addEventListener('pageshow', function (event) { if (event.persisted) resync(); });

    // ---- auto focus -------------------------------------------------------------------------
    function autoMode() {
        var sel = document.querySelector('[data-frame="autofocus-mode"]');
        if (sel) return sel.value === 'narrow' || sel.value === 'always' ? sel.value : 'off';
        var box = document.querySelector('[data-frame="autofocus"]');
        if (box) return box.checked ? 'narrow' : 'off';
        var attr = ROOT.getAttribute('data-frame-autofocus');
        if (attr === 'narrow' || attr === 'always') return attr;
        return 'off';
    }
    function rememberOrigin() {
        var st = store();
        try { if (st) st.setItem(KEY_ORIGIN, location.pathname); } catch (e) { /* private window */ }
    }
    function originPath() {
        var st = store();
        try { return (st && st.getItem(KEY_ORIGIN)) || location.pathname; } catch (e) { return location.pathname; }
    }
    function suppressAuto() {
        var st = store();
        try { if (st) st.setItem(KEY_NOAUTO + originPath(), '1'); } catch (e) { /* private window */ }
    }
    function autoSuppressed() {
        var st = store();
        try { return !!st && st.getItem(KEY_NOAUTO + location.pathname) === '1'; } catch (e) { return false; }
    }
    function clearSuppression() {
        var st = store();
        try {
            if (!st) return;
            Object.keys(st).filter(function (k) { return k.indexOf(KEY_NOAUTO) === 0; })
                .forEach(function (k) { st.removeItem(k); });
        } catch (e) { /* nothing to clear */ }
    }
    function mainWidth() {
        var main = document.querySelector('[data-frame="main"]') || document.querySelector('main');
        return main ? main.getBoundingClientRect().width : Infinity;
    }
    function autoMax() {
        var n = parseFloat(ROOT.getAttribute('data-frame-auto-max'));
        return isNaN(n) ? DEFAULT_AUTO_MAX : n;
    }
    function canAutoFocus() {
        var mode = autoMode();
        if (mode === 'off' || isFocus() || !isLarge() || autoSuppressed()) return false;
        if (mode === 'narrow' && mainWidth() >= autoMax()) return false;
        return true;
    }
    function maybeAutoFocus(drillLink) {
        if (!canAutoFocus()) return;
        setFocus(true, true);
        if (drillLink && drillLink.href) writeDrillHandoff(drillLink.href);
    }

    // ---- hover card beside a collapsed item (never title=) ----------------------------------
    var tip = null;
    function ensureTip() {
        if (tip) return tip;
        tip = document.createElement('div');
        tip.id = 'oc-frame-tip';
        tip.setAttribute('role', 'tooltip');
        tip.hidden = true;
        document.body.appendChild(tip);
        return tip;
    }
    function hideTip() { if (tip) tip.hidden = true; }
    function tipTextFor(el) {
        if (el.matches('[data-frame="toggle"], [data-frame="focus-toggle"]')) return el.getAttribute('data-frame-tip');
        if (!isCollapsed() || !isLarge()) return null;
        var own = el.getAttribute('data-frame-tip');
        if (own) return own;
        var label = el.querySelector('[data-frame-label]');
        return label ? label.textContent.trim() : null;
    }
    function showTip(el) {
        var text = tipTextFor(el);
        if (!text) return;
        var t = ensureTip();
        t.textContent = text;
        t.hidden = false;
        var r = el.getBoundingClientRect();
        if (el.matches('[data-frame="focus-toggle"]')) {
            var left = Math.min(window.innerWidth - t.offsetWidth - 8, Math.max(8, Math.round(r.left)));
            t.style.left = Math.max(8, left) + 'px';
            t.style.top = Math.round(r.bottom + 6) + 'px';
        } else {
            t.style.left = Math.round(r.right + 8) + 'px';
            t.style.top = Math.round(r.top + r.height / 2 - t.offsetHeight / 2) + 'px';
        }
    }
    var TIP_TARGET = '[data-frame="sidebar"] [data-frame-item], [data-frame="toggle"], [data-frame="focus-toggle"]';
    function tipTarget(event) {
        return event.target && event.target.closest ? event.target.closest(TIP_TARGET) : null;
    }
    document.addEventListener('pointerover', function (e) { var t = tipTarget(e); if (t) showTip(t); });
    document.addEventListener('pointerout', function (e) { if (tipTarget(e)) hideTip(); });
    document.addEventListener('focusin', function (e) { var t = tipTarget(e); if (t) showTip(t); });
    document.addEventListener('focusout', function (e) { if (tipTarget(e)) hideTip(); });

    // ---- trigger guards ---------------------------------------------------------------------
    function isPrimaryUnmodifiedClick(event) {
        return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
    }
    function hasTextSelection() {
        var sel = window.getSelection && window.getSelection();
        return !!(sel && !sel.isCollapsed && String(sel).trim().length > 0);
    }
    function linkLeavesThisPage(link) {
        if (!link) return false;
        var base = document.querySelector('base[target]');
        var tgt = (link.getAttribute('target') || (base && base.getAttribute('target')) || '').toLowerCase();
        if (tgt && tgt !== '_self') return true;
        if (link.hasAttribute('download')) return true;
        return link.origin !== location.origin;
    }

    // Full-page drill link: only enters when this click genuinely navigates THIS page (not htmx
    // prevented in place, not new tab/download/other origin; oconeco-ui#223).
    function drillLinkFor(event, drill) {
        if (event.defaultPrevented || !isPrimaryUnmodifiedClick(event)) return null;
        var link = drill.closest('a[href], area[href]') || event.target.closest('a[href], area[href]');
        if (!link) return {}; // a button or row that is not a link: allow same-page auto focus
        if (linkLeavesThisPage(link)) return null;
        return link;
    }

    var CONTAINER_TAGS = { TBODY: 1, TABLE: 1, UL: 1, OL: 1, DIV: 1, SECTION: 1, MAIN: 1, NAV: 1 };
    var SELECT_ITEM_SELECTOR = 'a, button, tr, li, [role="row"], [role="treeitem"], [role="option"], [data-row-id], [hx-get], [hx-post]';
    var NON_SELECT_CONTROL = 'input[type="checkbox"], input[type="radio"], select, summary, label';

    // In-page / HTMX selection (row click, tree node click, detail loader): works even when htmx
    // calls event.preventDefault(). Ignores text selection, modifier clicks, [data-frame-no-focus],
    // and blank padding / checkboxes inside a container.
    function isValidSelectClick(event, trigger) {
        if (!isPrimaryUnmodifiedClick(event) || hasTextSelection()) return false;
        var target = event.target;
        if (!target || !target.closest) return false;
        if (target.closest('[data-frame-no-focus]')) return false;
        var link = target.closest('a[href], area[href]');
        if (link && linkLeavesThisPage(link)) return false;
        if (CONTAINER_TAGS[trigger.tagName] && target !== trigger) {
            if (target.closest(NON_SELECT_CONTROL)) return false;
            var item = target.closest(SELECT_ITEM_SELECTOR);
            if (!item || !trigger.contains(item)) return false;
        }
        return true;
    }

    // ---- delegated event listeners (survive htmx swaps) -------------------------------------
    document.addEventListener('click', function (event) {
        var target = event.target;
        if (!target || !target.closest) return;
        if (target.closest('[data-frame="toggle"]')) { setCollapsed(!isCollapsed()); return; }
        if (target.closest('[data-frame="focus-toggle"]')) { setFocus(true, false, true); return; }
        if (target.closest('[data-frame="focus-exit"]')) { setFocus(false, false, true); return; }

        var trigger = target.closest('[data-frame-focus-on]');
        if (!trigger) return;
        var kind = trigger.getAttribute('data-frame-focus-on');
        if (kind === 'drill') {
            var drillLink = drillLinkFor(event, trigger);
            if (drillLink) maybeAutoFocus(drillLink.href ? drillLink : null);
        } else if (kind === 'select') {
            if (isValidSelectClick(event, trigger)) maybeAutoFocus(null);
        } else if (kind === 'work') {
            if (isValidSelectClick(event, trigger)) maybeAutoFocus(null);
        }
    });

    // Optional workspace/editor trigger: focusing an editable field inside [data-frame-focus-on="work"].
    var WORK_INPUT = 'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), textarea, [contenteditable="true"]';
    document.addEventListener('focusin', function (event) {
        var target = event.target;
        if (!target || !target.closest || !target.matches) return;
        var work = target.closest('[data-frame-focus-on="work"]');
        if (!work || target.closest('[data-frame-no-focus]')) return;
        if (target.matches(WORK_INPUT)) maybeAutoFocus(null);
    });

    document.addEventListener('change', function (event) {
        var el = event.target;
        if (!el || !el.matches) return;
        if (el.matches('[data-frame="autofocus-mode"]')) {
            var v = el.value;
            if (v === 'off') {
                save('frame.autofocus', false);
            } else if (v === 'always') {
                save('frame.autofocus', true);
                save('frame.autofocus.always', true);
                clearSuppression();
            } else {
                save('frame.autofocus', true);
                save('frame.autofocus.always', false);
                clearSuppression();
            }
            return;
        }
        if (el.matches('[data-frame="autofocus"]')) {
            save('frame.autofocus', el.checked);
            if (el.checked) clearSuppression();
        }
    });

    if (window.keymap) {
        window.keymap.register({
            id: 'frame.sidebar', scope: 'global', keys: ['$mod+Backslash'], label: 'Collapse or expand the left menu',
            handler: function (event) {
                if (!isLarge() || isFocus()) return;
                event.preventDefault();
                setCollapsed(!isCollapsed());
            }
        });
        window.keymap.register({
            id: 'frame.focus', scope: 'global', keys: ['$mod+Shift+Backslash'], label: 'Focus mode: hide the menu and the details panel',
            handler: function (event) {
                if (!isLarge()) return;
                event.preventDefault();
                setFocus(!isFocus(), false);
            }
        });
    }

    function onReady() {
        if (pendingAutoFold) {
            pendingAutoFold = false;
            foldAuxiliaryPanels();
        }
        sync();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady);
    else onReady();
})();
