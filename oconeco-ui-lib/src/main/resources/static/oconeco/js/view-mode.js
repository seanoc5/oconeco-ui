/**
 * view-mode.js -- the Basic / Advanced toggle of oconeco/view-mode (oconeco-ui#142).
 * DOM contract (see that fragment's comment): [data-oconeco-view-mode][data-view-mode-id][data-view]
 * holds two buttons [data-view-option="basic|advanced"] and a [data-view-hidden-note] line; any
 * section[data-oconeco-advanced] (optionally with data-oconeco-advanced-count) on the page is hidden in
 * Basic. In Basic the note reads "Advanced view: 2 citations" when a hidden panel holds items, so hidden
 * data is never silent; clicking the note's button switches to Advanced.
 *
 * Persistence is server-side, like panel.js: with <meta name="oconeco-panel-prefs-url"> the choice is
 * PUT as {panelId: 'view-mode:<pageType>', view: 'basic'|'advanced'}. No localStorage.
 * The `v` key registers through keymap.js (id `view.toggle`), never a raw keydown listener.
 */
(function () {
    'use strict';
    if (window.oconecoViewModeLoaded) return; // fand-app re-runs scripts inside a swapped <main>
    window.oconecoViewModeLoaded = true;

    function csrfHeaders() {
        var tokenEl = document.querySelector('meta[name="_csrf"]');
        var headerEl = document.querySelector('meta[name="_csrf_header"]');
        var headers = { 'Content-Type': 'application/json' };
        if (tokenEl && headerEl) headers[headerEl.getAttribute('content')] = tokenEl.getAttribute('content');
        return headers;
    }

    function save(panelId, view) {
        var meta = document.querySelector('meta[name="oconeco-panel-prefs-url"]');
        if (!meta || !meta.content || !panelId) return;
        fetch(meta.content, {
            method: 'PUT', credentials: 'same-origin', headers: csrfHeaders(),
            body: JSON.stringify({ panelId: panelId, view: view })
        }).catch(function () { /* a lost save only costs the remembered view */ });
    }

    function toggleEl() { return document.querySelector('[data-oconeco-view-mode]'); }

    function panelTitle(section) {
        var h = section.querySelector('[id$="-title"]');
        return h ? h.textContent.trim() : '';
    }

    function noteText(hiddenPanels) {
        var parts = [];
        hiddenPanels.forEach(function (section) {
            var n = parseInt(section.getAttribute('data-oconeco-advanced-count'), 10);
            if (n > 0) parts.push(n + ' ' + panelTitle(section).toLowerCase());
        });
        return parts.length ? 'Advanced view: ' + parts.join(', ') : '';
    }

    // Applies the toggle's current data-view to every advanced panel and to the "hidden items" note.
    function apply() {
        var el = toggleEl();
        if (!el) return;
        var view = el.getAttribute('data-view') === 'advanced' ? 'advanced' : 'basic';
        var panels = Array.prototype.slice.call(document.querySelectorAll('[data-oconeco-advanced]'));
        panels.forEach(function (section) { section.hidden = view === 'basic'; });
        el.querySelectorAll('[data-view-option]').forEach(function (btn) {
            btn.setAttribute('aria-pressed', btn.getAttribute('data-view-option') === view ? 'true' : 'false');
        });
        var note = el.querySelector('[data-view-hidden-note]');
        if (!note) return;
        var text = view === 'basic' ? noteText(panels) : '';
        note.textContent = '';
        if (text) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-view-option', 'advanced');
            btn.className = 'underline hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';
            btn.textContent = text;
            note.appendChild(btn);
        }
        note.hidden = !text;
    }

    function setView(view) {
        var el = toggleEl();
        if (!el || el.getAttribute('data-view') === view) return;
        el.setAttribute('data-view', view);
        apply();
        save(el.getAttribute('data-view-mode-id'), view);
    }

    document.addEventListener('click', function (event) {
        var btn = event.target.closest && event.target.closest('[data-view-option]');
        if (btn && btn.closest('[data-oconeco-view-mode]')) setView(btn.getAttribute('data-view-option'));
    });

    function registerKey() {
        if (!window.keymap || !window.keymap.register) return;
        window.keymap.register({
            id: 'view.toggle', scope: 'global', keys: ['v'], label: 'Toggle Basic / Advanced view',
            handler: function () {
                var el = toggleEl();
                if (el) setView(el.getAttribute('data-view') === 'advanced' ? 'basic' : 'advanced');
            }
        });
    }

    registerKey();
    if (window.htmx) {
        window.htmx.onLoad(function () { apply(); registerKey(); });
    } else {
        document.addEventListener('DOMContentLoaded', function () { apply(); registerKey(); });
    }
})();
