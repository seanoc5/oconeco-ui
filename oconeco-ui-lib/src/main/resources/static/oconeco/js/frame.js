/**
 * frame.js -- collapse the left menu to an icon rail, and focus mode (oconeco-ui#196). Markup
 * contract and the full rules: templates/oconeco/frame.html (fragment comment). Styling: css/frame.css.
 *
 * State is two classes on <html>, rendered by the server before first paint (no flash):
 *   oc-frame-collapsed  the viewer's own menu choice        pref  frame.sidebar  (open=false -> collapsed)
 *   oc-frame-focus      focus mode (menu + details hidden)  pref  frame.focus    (open=true  -> on)
 * plus the auto-focus switch                                pref  frame.autofocus (open=false -> off)
 * plus oc-frame-auto (only with oc-frame-focus)               pref  frame.autoentered (open=true -> the focus
 *   now on was entered by a drill click; it has to survive the page load that click causes)
 * Each change is PUT to <meta name="oconeco-panel-prefs-url"> as {panelId, open}, the same store as
 * panel fold state. Nothing goes to localStorage (policy rule 11).
 *
 * Focus mode is a CSS overlay. It never rewrites frame.sidebar or the details panel's own state, so
 * leaving focus restores exactly what was there, including a menu that was already collapsed.
 *
 * Collapse and focus are desktop only (lg, 64rem): below that the menu is the drawer and every
 * control here is a no-op.
 *
 * Keys (registered with keymap.js): Ctrl+\ collapses or expands the menu, Ctrl+Shift+\ enters or
 * leaves focus mode. While focus mode is on, Ctrl+\ does nothing (the menu is not on screen).
 * Esc never leaves focus mode: Esc closes layers only.
 *
 * Auto focus (drilling in), rules only, no learning. A click on [data-frame-focus-on="drill"]
 * enters focus mode when ALL hold: auto focus is on (default on), focus mode is off, the screen is
 * lg or wider, and the main area (the [data-frame="main"] element, else <main>) is narrower than
 * 1100 px (override with data-frame-auto-max="<px>" on <html>) -- measured BEFORE the menu hides, so a
 * wide screen stays manual. If the viewer leaves focus while it is still the auto entry, auto
 * entry stops for the list the drill started from, for the rest of this browser session
 * (sessionStorage keyed by that list's path; the list is remembered at auto entry because the
 * exit usually happens on the detail page the click loaded), until the viewer turns focus on by
 * hand or re-enables auto focus. It is never saved: the saved auto-focus switch is untouched, and a
 * new session or another device enters auto focus again. The same exit control and the same
 * restore as a manual entry.
 *
 * Back/forward cache: a page restored by Back keeps the classes it was left with, so a list left in
 * auto focus would come back still in focus mode after the viewer left focus on the detail page.
 * Every frame save is also mirrored in sessionStorage, and a persisted pageshow re-applies it.
 */
(function () {
    'use strict';
    if (window.oconecoFrameLoaded) return; // fand-app re-runs scripts inside a swapped <main>
    window.oconecoFrameLoaded = true;

    var LG = '(min-width: 64rem)';
    var ROOT = document.documentElement;
    var CLS_COLLAPSED = 'oc-frame-collapsed';
    var CLS_FOCUS = 'oc-frame-focus';
    var DEFAULT_AUTO_MAX = 1100;
    var CLS_AUTO = 'oc-frame-auto';
    var KEY_ORIGIN = 'oconeco.frame.autoorigin';
    var KEY_NOAUTO = 'oconeco.frame.noauto:';
    var KEY_STATE = 'oconeco.frame.state';
    // The current focus mode was entered by a drill click. A drill click usually loads a NEW page, so
    // this cannot live only in page memory: the server renders oc-frame-auto from frame.autoentered.
    var autoEntered = ROOT.classList.contains(CLS_FOCUS) && ROOT.classList.contains(CLS_AUTO);

    function isLarge() { return window.matchMedia(LG).matches; }
    function isCollapsed() { return ROOT.classList.contains(CLS_COLLAPSED); }
    function isFocus() { return ROOT.classList.contains(CLS_FOCUS); }

    function csrfHeaders() {
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        var headers = { 'Content-Type': 'application/json' };
        if (tokenEl && headerEl) headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        return headers;
    }

    // Mirror of this browser session's own frame saves (panelId -> open), so a page restored from the
    // back/forward cache can re-learn what a LATER page did. The server render cannot help there: a
    // bfcache page is not re-rendered. sessionStorage, like the suppression: transient, never a pref.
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
        } catch (e) { /* private window: a restored page keeps its own classes */ }
    }

    function save(panelId, open) {
        mirror(panelId, open);
        var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
        if (!meta || !meta.content) return;
        // keepalive: a drill click saves and navigates in the same breath; without it the browser may
        // cancel the PUT with the old page and the next page renders the old state.
        fetch(meta.content, {
            method: 'PUT', keepalive: true, credentials: 'same-origin', headers: csrfHeaders(),
            body: JSON.stringify({ panelId: panelId, open: open })
        }).catch(function () { /* a lost save only costs the remembered state */ });
    }

    // Keeps every control's own state attribute in step with the classes.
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

    function keyHint(which) {
        var seq = which === 'frame.sidebar' ? '$mod+Backslash' : '$mod+Shift+Backslash';
        var shown = window.keymap && window.keymap.formatKeySeq ? window.keymap.formatKeySeq(seq) : seq;
        return ' (' + shown.replace('Backslash', '\\') + ')';
    }

    function setCollapsed(collapsed) {
        if (!isLarge() || isFocus() || collapsed === isCollapsed()) return;
        ROOT.classList.toggle(CLS_COLLAPSED, collapsed);
        save('frame.sidebar', !collapsed);
        sync();
        fire('sidebar', collapsed);
    }

    function setFocus(on, auto) {
        if (!isLarge() || on === isFocus()) return;
        var wasAuto = autoEntered;
        if (on) {
            autoEntered = !!auto;
            if (auto) rememberOrigin();
            else clearSuppression(); // turning focus on by hand re-arms auto entry
        } else {
            if (autoEntered) suppressAuto();
            autoEntered = false;
        }
        ROOT.classList.toggle(CLS_FOCUS, on);
        ROOT.classList.toggle(CLS_AUTO, on && autoEntered);
        save('frame.focus', on);
        if (autoEntered !== wasAuto) save('frame.autoentered', autoEntered);
        sync();
        fire('focus', on);
    }

    // pageshow with persisted=true: the page came back from the back/forward cache with the classes it
    // had when the viewer left it (e.g. focus mode entered by the drill click), though a later page may
    // have left focus since. Re-apply the frame state those later pages saved. Suppression needs no
    // replay: autoSuppressed() reads sessionStorage live, at the next drill click.
    function resync() {
        var m = readMirror();
        if ('frame.sidebar' in m) ROOT.classList.toggle(CLS_COLLAPSED, m['frame.sidebar'] === false);
        if ('frame.focus' in m) ROOT.classList.toggle(CLS_FOCUS, m['frame.focus'] === true);
        if ('frame.autoentered' in m || 'frame.focus' in m) {
            var auto = isFocus() && m['frame.autoentered'] === true;
            ROOT.classList.toggle(CLS_AUTO, auto);
        }
        autoEntered = isFocus() && ROOT.classList.contains(CLS_AUTO);
        if ('frame.autofocus' in m) {
            document.querySelectorAll('[data-frame="autofocus"]').forEach(function (b) { b.checked = m['frame.autofocus'] !== false; });
        }
        sync();
    }
    window.addEventListener('pageshow', function (event) { if (event.persisted) resync(); });

    function fire(what, value) {
        document.dispatchEvent(new CustomEvent('oconeco:frame-change', { detail: { what: what, value: value } }));
    }

    // ---- auto focus -------------------------------------------------------------------------
    function autoOn() {
        var box = document.querySelector('[data-frame="autofocus"]');
        return box ? box.checked : ROOT.getAttribute('data-frame-autofocus') !== 'off';
    }
    // "The viewer left an auto entry": stop auto entry from THAT list for this browser session.
    // sessionStorage on purpose (transient UI state, not a layout preference, so the allowed exception
    // to the panel-prefs rule): saving it would turn auto focus off across sessions and devices while
    // the Auto focus switch still read On.
    function store() { try { return window.sessionStorage; } catch (e) { return null; } }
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
        try { if (st) st.setItem(KEY_NOAUTO + originPath(), '1'); } catch (e) { /* private window: this list may auto-enter again */ }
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
    function maybeAutoFocus() {
        if (!autoOn() || isFocus() || !isLarge() || autoSuppressed()) return;
        if (mainWidth() >= autoMax()) return;
        setFocus(true, true);
    }

    // ---- the hover card beside a collapsed item (never title=) ------------------------------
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
        if (el.matches('[data-frame="toggle"]')) return el.getAttribute('data-frame-tip');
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
        t.style.left = Math.round(r.right + 8) + 'px';
        t.style.top = Math.round(r.top + r.height / 2 - t.offsetHeight / 2) + 'px';
    }
    var TIP_TARGET = '[data-frame="sidebar"] [data-frame-item], [data-frame="toggle"]';
    function tipTarget(event) {
        return event.target && event.target.closest ? event.target.closest(TIP_TARGET) : null;
    }
    document.addEventListener('pointerover', function (e) { var t = tipTarget(e); if (t) showTip(t); });
    document.addEventListener('pointerout', function (e) { if (tipTarget(e)) hideTip(); });
    document.addEventListener('focusin', function (e) { var t = tipTarget(e); if (t) showTip(t); });
    document.addEventListener('focusout', function (e) { if (tipTarget(e)) hideTip(); });

    // Does this click carry THIS page away (or deeper into it)? Only then may it enter auto focus.
    // Not when the click opens elsewhere (new tab/window, download, another origin, mailto:/tel:),
    // or something already handled it (event.defaultPrevented: htmx-intercepted links, widgets).
    function navigatesThisPage(event, drill) {
        if (event.defaultPrevented || event.button !== 0) return false;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
        var link = drill.closest('a[href], area[href]') || event.target.closest('a[href], area[href]');
        if (!link) return true; // a button or row that is not a link: nothing to check
        var base = document.querySelector('base[target]');
        var tgt = (link.getAttribute('target') || (base && base.getAttribute('target')) || '').toLowerCase();
        if (tgt && tgt !== '_self') return false;
        if (link.hasAttribute('download')) return false;
        return link.origin === location.origin;
    }

    // ---- controls (one delegated listener, so htmx-swapped headers work) --------------------
    document.addEventListener('click', function (event) {
        var target = event.target;
        if (!target || !target.closest) return;
        if (target.closest('[data-frame="toggle"]')) { setCollapsed(!isCollapsed()); return; }
        if (target.closest('[data-frame="focus-toggle"]')) { setFocus(true, false); return; }
        if (target.closest('[data-frame="focus-exit"]')) { setFocus(false); return; }
        var drill = target.closest('[data-frame-focus-on="drill"]');
        if (drill && navigatesThisPage(event, drill)) maybeAutoFocus();
    });

    document.addEventListener('change', function (event) {
        var box = event.target;
        if (!box || !box.matches || !box.matches('[data-frame="autofocus"]')) return;
        save('frame.autofocus', box.checked);
        if (box.checked) clearSuppression();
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

    // A window resized below lg shows the drawer; back at lg the classes still apply, as rendered.
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync);
    else sync();
})();
