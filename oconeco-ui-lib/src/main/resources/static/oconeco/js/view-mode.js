/**
 * view-mode.js -- the Basic / Advanced toggle of oconeco/view-mode (oconeco-ui#142).
 * DOM contract (see that fragment's comment): [data-oconeco-view-mode][data-view-mode-id][data-view]
 * holds two buttons [data-view-option="basic|advanced"] and a [data-view-hidden-note] line; any
 * section[data-oconeco-advanced] (optionally with data-oconeco-advanced-count and the caller's
 * data-oconeco-advanced-singular / -plural words) on the page is hidden in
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

    // BEGIN note (pure: no DOM; tests/js/view-mode-note.test.js runs this block alone)
    // items: [{singular, plural, count}] for the hidden advanced panels (the caller's own words, from
    // data-oconeco-advanced-singular/-plural; nothing is guessed from the title); count is a number, or null when the panel
    // did not say how many items it holds (unknown). Known counts above zero read "2 citations" (one
    // reads "1 citation"); unknown ones are not dropped but pooled as "1 more section" / "3 more sections",
    // so Basic never hides content silently. A known zero is empty and says nothing.
    function viewNoteText(items) {
        var parts = [];
        var unknown = 0;
        items.forEach(function (item) {
            var n = item.count;
            if (n === null || n === undefined || isNaN(n)) { unknown++; return; }
            if (n <= 0) return;
            var one = item.singular, many = item.plural;
            if (!one || !many) { one = 'item'; many = 'items'; }
            parts.push(n + ' ' + (n === 1 ? one : many));
        });
        if (unknown) parts.push(unknown + ' more ' + (unknown === 1 ? 'section' : 'sections'));
        return parts.length ? 'Advanced view: ' + parts.join(' \u00b7 ') : '';
    }
    // END note

    function noteText(hiddenPanels) {
        return viewNoteText(hiddenPanels.map(function (section) {
            var raw = section.getAttribute('data-oconeco-advanced-count');
            return { singular: section.getAttribute('data-oconeco-advanced-singular'),
                     plural: section.getAttribute('data-oconeco-advanced-plural'), count: raw === null || raw === '' ? null : parseInt(raw, 10) };
        }));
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

    // Toggles whose Advanced view was forced by a deep link for this visit only (never saved), and the
    // toggles whose deep link has already been handled (so a later htmx swap does not undo the viewer's choice).
    var visitOnly = new WeakSet();
    var hashHandled = new WeakSet();

    function setView(view) {
        var el = toggleEl();
        if (!el) return;
        if (el.getAttribute('data-view') === view) {
            // Asking for the Advanced view that a deep link only borrowed makes it the viewer's choice.
            if (visitOnly.has(el)) { visitOnly.delete(el); save(el.getAttribute('data-view-mode-id'), view); }
            return;
        }
        visitOnly.delete(el);
        el.setAttribute('data-view', view);
        apply();
        save(el.getAttribute('data-view-mode-id'), view);
    }

    // A deep link (#q-cites) to an advanced panel, or to something inside one, that Basic hides would land
    // on nothing: show Advanced for this visit without saving the preference, then scroll to the target.
    // Runs for the load-time hash (once per toggle, so an htmx swap does not undo the viewer's choice)
    // and for every later hashchange (an in-page link click).
    function revealHashTarget(hash) {
        hash = typeof hash === 'string' ? hash : location.hash;
        var el = toggleEl();
        if (!el || el.getAttribute('data-view') === 'advanced' || !hash || hash.length < 2) return;
        var id;
        try { id = decodeURIComponent(hash.slice(1)); } catch (e) { id = hash.slice(1); }
        var target = document.getElementById(id);
        var panel = target && target.closest('[data-oconeco-advanced]');
        if (!panel) return;
        el.setAttribute('data-view', 'advanced');
        visitOnly.add(el);
        apply();
        target.scrollIntoView();
    }

    function revealOnLoad() {
        var el = toggleEl();
        if (!el || hashHandled.has(el)) return;
        hashHandled.add(el);
        revealHashTarget();
    }

    window.addEventListener('hashchange', function () { revealHashTarget(); });

    // Clicking a link to the hash already in the URL fires no hashchange, so the viewer who switched back
    // to Basic would click a #citations link and see nothing. Handle that same-hash click here.
    document.addEventListener('click', function (event) {
        var link = event.target.closest && event.target.closest('a[href^="#"]');
        if (!link || event.defaultPrevented) return;
        var hash = link.getAttribute('href');
        if (hash === location.hash) revealHashTarget(hash);
    });

    function init() { apply(); revealOnLoad(); registerKey(); }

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
        window.htmx.onLoad(init);
    } else {
        document.addEventListener('DOMContentLoaded', init);
    }
})();
