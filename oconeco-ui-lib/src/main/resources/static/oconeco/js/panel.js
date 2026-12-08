/**
 * panel.js -- collapse and height resize for every oconeco/panel :: panel/panelx on the page.
 * DOM contract (see that fragment's comment): section[data-panel] holds a
 * button[data-panel-toggle][aria-controls] and a div[data-panel-body]. A body whose bodyClass
 * includes `resize-y overflow-auto` has the browser's own drag handle; this file only records the
 * height the viewer settles on.
 *
 * Band click (oconeco-ui#181): a click anywhere on the header band ([data-panel-band]) folds or
 * unfolds, except on a link, button, field, [role=button], [data-no-fold] or inside a hover card, and
 * except a click that ends a text selection. aria-expanded stays on the chevron button.
 *
 * Resize moves the content (oconeco-ui#181): the body is a flex column and a [data-fill] table or
 * list inside takes the height the drag leaves. The drag cannot grow past the content: at
 * pointerdown the body's max-height is set to its natural (content) height, and a saved height
 * taller than that is clamped when the panel is bound or reopened.
 *
 * After every toggle a bubbling `oconeco:panel-toggle` CustomEvent (detail {panelId, open}) fires on
 * the section.
 *
 * Keyboard (issue #162, registered in keymap.js under scope `panel`): Shift+J / Shift+K move focus to
 * the next / previous visible panel's toggle button (scrolled into view; the button's focus ring shows
 * where you are), and `z` folds or unfolds the panel holding focus. Shift+J/K rather than `]p`/`[p`
 * because a `]` prefix would collide with the pager's own `[` / `]` keys.
 *
 * Persistence is opt-in and server-side: with <meta name="oconeco-panel-prefs-url"> on the page,
 * changes are PUT there as {panelId, open} / {panelId, heightPx}. Without it nothing is saved
 * (deliberately no localStorage: the policy keeps view preferences on the server).
 */
(function () {
    'use strict';
    if (window.oconecoPanelLoaded) return; // fand-app re-runs scripts inside a swapped <main>
    window.oconecoPanelLoaded = true;

    function csrfHeaders() {
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        var headers = { 'Content-Type': 'application/json' };
        if (tokenEl && headerEl) headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        return headers;
    }

    function save(update) {
        var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
        if (!meta || !meta.content || !update.panelId) return;
        fetch(meta.content, {
            method: 'PUT', credentials: 'same-origin', headers: csrfHeaders(), body: JSON.stringify(update)
        }).catch(function () { /* a lost save only costs the remembered state */ });
    }

    function toggle(btn) {
        var body = document.getElementById(btn.getAttribute('aria-controls'));
        if (!body) return;
        var open = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        body.hidden = !open;
        if (open) clampToContent(body);
        var section = btn.closest('[data-panel]');
        save({ panelId: section ? section.id : null, open: open });
        // Lets a panel's content load on first open (oconeco/cloud-panel, OconecoCloud.onFirstOpen).
        (section || btn).dispatchEvent(new CustomEvent('oconeco:panel-toggle', {
            bubbles: true, detail: { panelId: section ? section.id : null, open: open }
        }));
    }

    var HANDLE_PX = 24; // the browser's resize grip is about 15px; a little slack

    function isResizable(body) {
        var r = window.getComputedStyle(body).resize;
        return r === 'vertical' || r === 'both';
    }

    // The height the body would have with nothing forcing it taller: its fill children collapse to
    // their content. Measured by lifting the inline height and max-height for one synchronous layout
    // read, so nothing paints. 0 when the body is not rendered (folded, or not yet laid out).
    function naturalHeight(body) {
        if (body.hidden || body.getClientRects().length === 0) return 0;
        var h = body.style.height, mh = body.style.maxHeight;
        body.style.height = 'auto';
        body.style.maxHeight = 'none';
        var natural = body.offsetHeight;
        body.style.height = h;
        body.style.maxHeight = mh;
        return natural;
    }

    // A saved or dragged height taller than the content only adds blank space under the last row.
    function clampToContent(body) {
        if (!isResizable(body) || !body.style.height) return;
        var natural = naturalHeight(body);
        if (natural > 0 && body.offsetHeight > natural + 1) body.style.height = natural + 'px';
    }

    function bindBody(body) {
        if (body.dataset.panelBound) return;
        body.dataset.panelBound = '1';
        clampToContent(body);
        // A resize drag starts with pointerdown on the body's handle and may end anywhere, so the
        // pointerup is caught on the document, once per drag.
        body.addEventListener('pointerdown', function (event) {
            if (!isResizable(body)) return;
            // Only the handle (the bottom-right corner) resizes; a click on a row is not a drag, and
            // measuring the content on every click would force a layout of the whole table.
            var r = body.getBoundingClientRect();
            if (event.clientX < r.right - HANDLE_PX || event.clientY < r.bottom - HANDLE_PX) return;
            var before = body.offsetHeight;
            var natural = naturalHeight(body);
            var priorMax = body.style.maxHeight;
            // The browser's own handle honours max-height, so growth stops where the content does.
            if (natural > 0) body.style.maxHeight = natural + 'px';
            document.addEventListener('pointerup', function () {
                body.style.maxHeight = priorMax;
                var after = body.offsetHeight;
                if (natural > 0 && after > natural) {
                    body.style.height = natural + 'px';
                    after = natural;
                }
                if (Math.abs(after - before) > 2) {
                    var section = body.closest('[data-panel]');
                    save({ panelId: section ? section.id : null, heightPx: Math.round(after) });
                }
            }, { once: true });
        });
    }

    function bindAll(root) {
        (root.querySelectorAll ? root : document).querySelectorAll('[data-panel-body]').forEach(bindBody);
        if (root.matches && root.matches('[data-panel-body]')) bindBody(root);
    }

    // Anything a click on the band must leave alone: controls, links, a popped hover card.
    var INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role=button], [contenteditable], [data-no-fold], [popover]';

    function endsTextSelection() {
        var sel = window.getSelection ? window.getSelection() : null;
        return !!sel && !sel.isCollapsed && String(sel).length > 0;
    }

    // One delegated click listener covers panels swapped in later, with no per-button binding.
    // The chevron button folds as before; a click elsewhere on the band folds too (oconeco-ui#181).
    document.addEventListener('click', function (event) {
        var target = event.target;
        if (!target || !target.closest) return;
        var btn = target.closest('[data-panel-toggle]');
        if (btn) { toggle(btn); return; }
        var band = target.closest('[data-panel-band]');
        if (!band) return;
        var inner = target.closest(INTERACTIVE);
        if (inner && band.contains(inner)) return;
        if (target.closest('[popover]')) return;
        if (endsTextSelection()) return;
        var own = band.querySelector('[data-panel-toggle]');
        if (own) toggle(own);
    });

    // ---- keyboard (issue #162) --------------------------------------------------------------
    // Panels in document order that are actually rendered (a panel inside a folded panel is not).
    function visiblePanels() {
        return Array.prototype.filter.call(document.querySelectorAll('[data-panel]'), function (p) {
            return p.getClientRects().length > 0 && p.querySelector('[data-panel-toggle]');
        });
    }

    // The innermost panel holding focus, else the one last reached by these keys.
    var lastPanel = null;
    function currentPanel() {
        var active = document.activeElement;
        var held = active && active.closest ? active.closest('[data-panel]') : null;
        return held || (lastPanel && document.contains(lastPanel) ? lastPanel : null);
    }

    function focusPanel(section) {
        var btn = section.querySelector('[data-panel-toggle]');
        lastPanel = section;
        btn.focus({ preventScroll: true });
        // The toggle is a small target; bring the whole panel (or its top, if taller than the
        // viewport) into view so the user sees where they landed.
        if (section.scrollIntoView) section.scrollIntoView({ block: 'nearest' });
    }

    function stepPanel(delta) {
        var panels = visiblePanels();
        if (panels.length === 0) return;
        var at = panels.indexOf(currentPanel());
        var next = at < 0 ? (delta > 0 ? 0 : panels.length - 1) : Math.min(panels.length - 1, Math.max(0, at + delta));
        focusPanel(panels[next]);
    }

    function foldCurrent() {
        var section = currentPanel();
        var btn = section && section.querySelector('[data-panel-toggle]');
        if (!btn) return false;
        var body = document.getElementById(btn.getAttribute('aria-controls'));
        var hadFocusInside = body && body.contains(document.activeElement);
        toggle(btn);
        // Folding hides the body: take focus with it to the toggle so the user is not left on nothing.
        if (hadFocusInside && body.hidden) btn.focus({ preventScroll: true });
        return true;
    }

    if (window.keymap) {
        window.keymap.register({
            id: 'panel.next', scope: 'panel', keys: ['Shift+J'], label: 'Jump to the next panel',
            handler: function (event) { event.preventDefault(); stepPanel(1); }
        });
        window.keymap.register({
            id: 'panel.prev', scope: 'panel', keys: ['Shift+K'], label: 'Jump to the previous panel',
            handler: function (event) { event.preventDefault(); stepPanel(-1); }
        });
        window.keymap.register({
            id: 'panel.fold', scope: 'panel', keys: ['z'], label: 'Fold or unfold the current panel',
            handler: function (event) { if (foldCurrent()) event.preventDefault(); }
        });
    }

    document.addEventListener('htmx:historyRestore', function () {
        document.querySelectorAll('[data-panel-body][data-panel-bound]').forEach(function (el) {
            delete el.dataset.panelBound;
        });
        bindAll(document);
    });

    if (window.htmx) {
        window.htmx.onLoad(function (el) { bindAll(el); });
    } else {
        document.addEventListener('DOMContentLoaded', function () { bindAll(document); });
    }
})();
